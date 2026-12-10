// Conexão AAP com os AirPods pelo aap-bridge.py (o GJS não abre socket L2CAP). Fica aberta enquanto os AirPods
// estão conectados: os AirPods só mandam avisos quando a bateria ou o modo mudam. Nunca lança para o widget.
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import {AAP_START, modeCommands, parseAap} from './airpods.js';

const toHex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join('');
const fromHex = h => Uint8Array.from(h.match(/../g) ?? [], x => parseInt(x, 16));

export class AirPodsLink {
    constructor(dir, mac, {onMode, onBattery, onClose}) {
        this._closed = false;
        try {
            this._proc = Gio.Subprocess.new(['python3', '-I', `${dir}/aap-bridge.py`, mac],
                Gio.SubprocessFlags.STDIN_PIPE | Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
        } catch (e) {
            console.warn(`bt-headset-battery: aap-bridge: ${e.message}`);
            GLib.idle_add(GLib.PRIORITY_DEFAULT, () => (onClose(), GLib.SOURCE_REMOVE));
            return;
        }
        this._in = this._proc.get_stdin_pipe();
        const out = new Gio.DataInputStream({base_stream: this._proc.get_stdout_pipe()});
        this._cancel = new Gio.Cancellable();
        const read = () => out.read_line_async(GLib.PRIORITY_DEFAULT, this._cancel, (s, res) => {
            let line;
            try {
                [line] = s.read_line_finish_utf8(res);
            } catch {
                line = null;
            }
            if (line === null) {
                if (!this._closed)
                    onClose();
                return;
            }
            const ev = parseAap(fromHex(line.trim()));
            if (ev?.mode)
                onMode(ev.mode);
            else if (ev?.battery) {
                this._stopRetry();
                onBattery(ev.battery);
            }
            read();
        });
        read();
        // logo após (re)conectar, os AirPods ignoram o início: repete até a bateria chegar
        let tries = 0;
        const start = () => AAP_START.forEach(p => this._write(p));
        start();
        this._retry = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 3, () => {
            if (++tries > 10) {
                this._retry = 0;
                return GLib.SOURCE_REMOVE;
            }
            start();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _stopRetry() {
        if (this._retry)
            GLib.source_remove(this._retry);
        this._retry = 0;
    }

    _write(bytes) {
        if (!this._in || this._closed)
            return false;
        try {
            this._in.write_all(new TextEncoder().encode(`${toHex(bytes)}\n`), null);
            return true;
        } catch (e) {
            console.warn(`bt-headset-battery: AAP: ${e.message}`);
            return false;
        }
    }

    // mesma interface do QcyLink: a confirmação chega pelo onMode
    setMode(id) {
        return Promise.resolve(modeCommands(id).every(p => this._write(p)));
    }

    close() {
        this._closed = true;
        this._stopRetry();
        this._cancel?.cancel();
        this._proc?.force_exit();
        this._proc = this._in = null;
    }
}
