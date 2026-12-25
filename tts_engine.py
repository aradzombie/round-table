"""Kokoro text-to-speech helper (build 5; 16g: GPU first, CPU fallback). Runs inside a tts venv; the server calls it as a child process (tts_worker mode)
so the server itself stays standard-library only. Reads JSON lines on stdin {id,text,voice,speed,out}, writes {id,ok,error,secs} lines.
16g: with onnxruntime-gpu or -directml present, the first choice is the GPU (CUDA, else DirectML). If the GPU session fails to start, or a run fails,
the session is rebuilt once on the CPU (the int8 model, as before) and the line is run again. Env: RT_TTS_PROVIDER = auto (default) | cpu | <any provider name>
(a bad name forces the fallback, for tests); RT_TTS_GPU_MODEL = model file used on the GPU (default: the same model as the CPU); RT_TTS_LOG = log file."""
import json, os, sys, time, wave
from pathlib import Path
HERE = Path(__file__).resolve().parent
MODELS = Path(os.environ.get("RT_TTS_MODELS", str(HERE / "tts-models")))
CPU_MODEL = MODELS / "kokoro-v1.0.int8.onnx"
VOICES = MODELS / "voices-v1.0.bin"
GPU_MODEL = Path(os.environ.get("RT_TTS_GPU_DIR", str(HERE / "tts-models-gpu"))) / "kokoro-v1.0.onnx"   # fp32: the int8 one has no GPU kernels
LOG = Path(os.environ.get("RT_TTS_LOG", str(HERE / "tts_engine.log")))
def log(msg):
    try:
        with open(LOG, "a", encoding="utf-8") as f:
            f.write(time.strftime("%Y-%m-%d %H:%M:%S ") + msg + "\n")
    except OSError:
        pass
def build(use_gpu):
    """(Kokoro, provider_name). GPU: DirectML then CPU in onnxruntime's own list; the first provider the session really uses is reported."""
    import onnxruntime as rt
    from kokoro_onnx import Kokoro
    if use_gpu:
        want = os.environ.get("RT_TTS_PROVIDER", "auto")
        if hasattr(rt, "preload_dlls"):
            try:
                rt.preload_dlls()   # the CUDA and cuDNN pip wheels sit in site-packages\nvidia; this finds them
            except Exception:
                pass
        avail = rt.get_available_providers()
        names = [p for p in ("CUDAExecutionProvider", "DmlExecutionProvider") if p in avail] if want == "auto" else [want]
        if want == "auto" and not os.environ.get("RT_TTS_GPU_MODEL") and not GPU_MODEL.exists():
            raise RuntimeError("no fp32 GPU model (%s): the int8 model has no GPU kernels" % GPU_MODEL)   # 16g.1: take the CPU path, never int8 on CUDA
        model = os.environ.get("RT_TTS_GPU_MODEL") or (str(GPU_MODEL) if GPU_MODEL.exists() else str(CPU_MODEL))
        so = rt.SessionOptions()
        so.enable_mem_pattern = False   # DirectML wants this off
        so.execution_mode = rt.ExecutionMode.ORT_SEQUENTIAL
        sess = rt.InferenceSession(model, so, providers=names + ["CPUExecutionProvider"])
    else:
        model = str(CPU_MODEL)
        sess = rt.InferenceSession(model, providers=["CPUExecutionProvider"])
    k = Kokoro.from_session(sess, str(VOICES))
    k._gpu = use_gpu
    return k, sess.get_providers()[0]
def make(k, req, np, warm=False):
    if os.environ.get("RT_TTS_TEST_FAIL_RUN") and getattr(k, "_gpu", False) and not warm:
        raise RuntimeError("test: forced GPU run failure")
    parts, sr = [], 24000
    for piece in req["pieces"]:
        a, sr = k.create(piece, voice=req["voice"], speed=float(req.get("speed", 1.0)), lang=req.get("lang", "en-us"))
        parts.append(a)
        parts.append(np.zeros(int(sr * 0.12), dtype=np.float32))
    return (np.concatenate(parts) if parts else np.zeros(1, dtype=np.float32)), sr
def main():
    import numpy as np
    out = os.fdopen(os.dup(1), "w", encoding="utf-8")   # onnxruntime may print warnings on stdout: keep the real stdout for the JSON lines only
    os.dup2(2, 1)
    want_gpu = os.environ.get("RT_TTS_PROVIDER", "auto") != "cpu"
    k = prov = None
    if want_gpu:
        try:
            import onnxruntime as rt
            if os.environ.get("RT_TTS_PROVIDER", "auto") == "auto" and not {"CUDAExecutionProvider", "DmlExecutionProvider"} & set(rt.get_available_providers()):
                raise RuntimeError("no GPU provider in this venv")
            k, prov = build(True)
            make(k, {"pieces": ["Ready."], "voice": "af_heart"}, np, True)   # one short test run: a GPU that loads but cannot run is found now, not on the first answer
            if prov == "CPUExecutionProvider":
                log("GPU asked for but session runs on CPU")
                k = None
        except Exception as e:
            log("GPU start failed (%s: %s); using the CPU" % (type(e).__name__, str(e)[:160].replace("\n", " ")))
            k = None
    if k is None:
        k, prov = build(False)
    log("engine ready on %s" % prov)
    print(json.dumps({"ready": True, "provider": prov}), file=out, flush=True)
    for line in sys.stdin:
        try:
            req = json.loads(line)
        except ValueError:
            continue
        t0 = time.time()
        try:
            try:
                audio, sr = make(k, req, np)
            except Exception as e:
                if prov == "CPUExecutionProvider":
                    raise
                log("run failed on %s (%s: %s); rebuilt on the CPU" % (prov, type(e).__name__, str(e)[:160].replace("\n", " ")))
                k, prov = build(False)
                audio, sr = make(k, req, np)
            pcm = (np.clip(audio, -1, 1) * 32767).astype("<i2")
            tmp = req["out"] + "." + str(time.time_ns()) + ".tmp"
            with wave.open(tmp, "wb") as w:
                w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes(pcm.tobytes())
            Path(tmp).replace(req["out"])
            print(json.dumps({"id": req["id"], "ok": True, "secs": round(time.time() - t0, 2), "provider": prov}), file=out, flush=True)
        except Exception as e:
            print(json.dumps({"id": req.get("id"), "ok": False, "error": type(e).__name__ + ": " + str(e)[:200]}), file=out, flush=True)
main()
