"""Sealed HTTPS-independent Work messages. Client requires Python 3 and OpenSSL 3."""
import argparse
import base64
import json
import os
import subprocess
import sys
import time
import uuid
from pathlib import Path


def openssl(*args, data=b""):
    proc = subprocess.run(["openssl", *map(str, args)], input=data, capture_output=True)
    if proc.returncode:
        raise ValueError("OpenSSL could not process the Work envelope.")
    return proc.stdout


def identity(directory):
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    key, cert = directory / "key.pem", directory / "cert.pem"
    if not key.exists():
        if cert.exists():
            raise ValueError("Missing private key for this identity.")
        temporary = directory / "new-key.pem"
        openssl("genpkey", "-algorithm", "RSA", "-pkeyopt", "rsa_keygen_bits:3072", "-out", temporary)
        os.replace(temporary, key)
    if not cert.exists():
        temporary = directory / "new-cert.pem"
        openssl("req", "-new", "-x509", "-key", key, "-days", "3650", "-subj", "/CN=Sputnik Work", "-out", temporary)
        os.replace(temporary, cert)
    return key, cert


def seal(cert, value):
    raw = json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode()
    encrypted = openssl("cms", "-encrypt", "-binary", "-aes-256-gcm", "-outform", "DER",
                        "-recip", cert, "-keyopt", "rsa_padding_mode:oaep", "-keyopt", "rsa_oaep_md:sha256", data=raw)
    return base64.b64encode(encrypted).decode()


def unseal(key, cert, encoded):
    raw = base64.b64decode(encoded.strip(), validate=True)
    decoded = openssl("cms", "-decrypt", "-binary", "-inform", "DER", "-recip", cert, "-inkey", key, data=raw)
    return json.loads(decoded)


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=["prepare", "open"])
    parser.add_argument("directory", type=Path, help="Private directory for this request")
    parser.add_argument("--server-cert", type=Path)
    args = parser.parse_args()
    if args.mode == "prepare":
        args.directory.mkdir(mode=0o700, parents=True, exist_ok=False)
        _, cert = identity(args.directory)
        request_id = str(uuid.uuid4())
        req = json.load(sys.stdin)
        req.update(id=request_id, expires=int(time.time()) + 900, reply_cert=cert.read_text())
        encoded = seal(args.server_cert, req)
        (args.directory / "id").write_text(request_id)
        (args.directory / "request").write_text(encoded)
        print(encoded)
    else:
        result = unseal(args.directory / "key.pem", args.directory / "cert.pem", sys.stdin.read())
        if result["id"] != (args.directory / "id").read_text():
            raise ValueError("Unexpected request ID in response.")
        print(json.dumps(result, ensure_ascii=False))
        if not result.get("ok"):
            sys.exit(1)


if __name__ == "__main__":
    main()
