"""
VERBALIS — prova del motore senza l'app.

Invia alla scheda gli stessi messaggi JSON Lines dell'app (protocollo v1):
metà corsa, fine corsa, ritorno a zero. Stampa le risposte di debug del
firmware, con la posizione in passi.

Uso (chiudi prima l'app o il monitor seriale, la porta dev'essere libera):
    pip install pyserial
    python3 test_motore.py /dev/cu.usbserial-XXXX
"""
import serial, time, json, sys
p = serial.Serial(sys.argv[1], 115200, timeout=0.05)
time.sleep(2.0)  # la scheda può riavviarsi all'apertura
p.reset_input_buffer()
p.write(b'{"v":1,"type":"hello","app":"VERBALIS","baud":115200}\n')
p.write(b'{"debug":true}\n')
def send(motion, secs, amb=False):
    end = time.time() + secs
    seq = 0
    while time.time() < end:
        seq += 1
        p.write((json.dumps({"v":1,"type":"state","seq":seq,"ts":int(time.time()*1000),"toxicity":7,"peakToxicity":8,"tension":5,"style":"neutral","ambiguous":amb,"confidence":0.7,"motion":motion,"active":True}, separators=(',',':'))+"\n").encode())
        time.sleep(0.1)
        out = p.read(4096)
        if out: print(out.decode(errors='replace').strip())
for m, s in [(0.5, 3), (1.0, 3), (0.0, 6)]:
    print(f"--- motion {m} per {s}s"); send(m, s)
p.close()
