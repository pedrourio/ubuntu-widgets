#!/usr/bin/env python3
# Ponte entre o widget e os AirPods: o GJS não abre socket L2CAP, o Python sim.
# Uso: aap-bridge.py MAC. stdin: um pacote em hex por linha, enviado como está. stdout: cada pacote recebido, em hex.
# Sai quando os AirPods fecham a conexão ou quando o stdin fecha (widget fechou).
import os, select, socket, sys

s = socket.socket(socket.AF_BLUETOOTH, socket.SOCK_SEQPACKET, socket.BTPROTO_L2CAP)
s.settimeout(10)
s.connect((sys.argv[1], 0x1001))
s.setblocking(False)
buf = b''
while True:
    r, _, _ = select.select([s, sys.stdin.fileno()], [], [])
    if s in r:
        p = s.recv(1024)
        if not p:
            break
        sys.stdout.write(p.hex() + '\n')
        sys.stdout.flush()
    if sys.stdin.fileno() in r:
        chunk = os.read(sys.stdin.fileno(), 4096)
        if not chunk:
            break
        buf += chunk
        while b'\n' in buf:
            line, buf = buf.split(b'\n', 1)
            if line.strip():
                s.send(bytes.fromhex(line.decode().strip()))
s.close()
