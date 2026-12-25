"""Test 3: a request that does not come from this PC is refused without a device key. Port 18992. Made-up data only.
The server listens on 127.0.0.1 only; a phone would reach it through a proxy that adds forwarding headers and a made-up host name (RT_EXTRA_HOSTS)."""
import sys, json, socket
sys.path.insert(0, ".")
from rt_harness import *
import http.client

C = Checks("off-PC requests need a device key")
folder = fresh_copy("offpc test")
PORT = 18992
srv = Server(folder, PORT, env={"RT_EXTRA_HOSTS": "phone.example.test"}).start()


def raw(method, path, headers, body=None):
    c = http.client.HTTPConnection("127.0.0.1", PORT, timeout=15)
    h = dict(headers)
    if body is not None:
        body = json.dumps(body)
        h["Content-Type"] = "application/json"
    c.request(method, path, body=body, headers=h)
    r = c.getresponse()
    data = r.read().decode("utf-8", "replace")
    c.close()
    return r.status, data


try:
    s = socket.socket()
    s.settimeout(2)
    # the listening socket is on loopback only
    ips = [a for a in socket.getaddrinfo(socket.gethostname(), PORT, socket.AF_INET) if not a[4][0].startswith("127.")]
    refused = 0
    for a in ips[:3]:
        t = socket.socket()
        t.settimeout(2)
        try:
            t.connect((a[4][0], PORT))
        except OSError:
            refused += 1
        finally:
            t.close()
    C.ok("the port does not answer on this PC's other network addresses (%d tried)" % len(ips[:3]), refused == len(ips[:3]))
    code, _ = raw("GET", "/api/state", {"Host": "127.0.0.1:%d" % PORT, "X-RT-Local": "1"})
    C.ok("this PC's page, no key: allowed", code == 200, str(code))
    code, body = raw("GET", "/api/state", {"Host": "phone.example.test"})
    C.ok("through the extra host, no key: refused", code in (401, 403), "%s %s" % (code, body[:100]))
    code, body = raw("GET", "/api/state", {"Host": "127.0.0.1:%d" % PORT, "X-Forwarded-For": "203.0.113.9"})
    C.ok("a proxied request pretending to be loopback, no key: refused", code in (401, 403), "%s %s" % (code, body[:100]))
    code, body = raw("GET", "/api/state", {"Host": "phone.example.test", "X-RT-Device": "not-a-real-key"})
    C.ok("a wrong key: refused", code in (401, 403), "%s %s" % (code, body[:100]))
    code, body = raw("POST", "/api/post", {"Host": "phone.example.test", "Origin": "https://phone.example.test"}, {"author": "Owner", "body": "hello from outside", "request_id": "x1"})
    C.ok("a post from outside without a key: refused", code in (401, 403), "%s %s" % (code, body[:100]))
    code, body = raw("POST", "/api/setup", {"Host": "phone.example.test", "Origin": "https://phone.example.test"}, {"name": "X", "seats": ["Claude"]})
    C.ok("first-start setup from outside: refused", code in (401, 403), "%s %s" % (code, body[:100]))
    code, body = raw("GET", "/api/state", {"Host": "evil.example.test"})
    C.ok("an unknown host name: refused", code == 403, "%s" % code)
    st = srv.state()
    C.ok("nothing got in: the table is empty and setup is still not done", st["count"] == 0 and st["setup_done"] is False)
    # a seat token still works for seats (not a device key)
    code, body = raw("GET", "/api/state", {"Host": "127.0.0.1:%d" % PORT, "X-RT-Local": "1"})
    # enrol a device and use its key from outside
    code, v = srv.post("/api/enrol-new", {})
    C.ok("this PC can make a one-time phone link", code == 200 and "link" in v, str(v)[:200])
    if code == 200:
        link = v["link"]
        tok = link.split("=")[-1].split("&")[0].split("#")[-1]
        code, body = raw("POST", "/api/enrol", {"Host": "phone.example.test", "Origin": "https://phone.example.test"}, {"code": tok, "name": "test phone"})
        C.ok("the one-time link turns into a device key", code == 200 and "token" in body, "%s %s" % (code, body[:160]))
        if code == 200:
            key = json.loads(body)["token"]
            code, body = raw("GET", "/api/state", {"Host": "phone.example.test", "X-RT-Device": key})
            C.ok("with the key, the extra host can read the table", code == 200, "%s %s" % (code, body[:120]))
            code, body = raw("POST", "/api/enrol", {"Host": "phone.example.test", "Origin": "https://phone.example.test"}, {"code": tok, "name": "again"})
            C.ok("the one-time link cannot be used twice", code != 200, "%s" % code)
finally:
    srv.stop()
ok = C.done()
sys.exit(0 if ok else 1)
