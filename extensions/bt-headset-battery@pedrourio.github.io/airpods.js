// Protocolo AAP dos AirPods (L2CAP PSM 0x1001), testado nos AirPods Pro 3 em 2026-12-10, a partir do LibrePods.
// Só estes pacotes vão aos AirPods: os três da abertura (iguais aos do iPhone) e a troca de modo.
// Sem dependências do GNOME: testável com `gjs -m check.js`.

export const AAP_UUID = '74ec2172-0bad-4d01-8f77-997b2be0722a';

export const AIRPODS_MODES = [
    {id: 'off', name: 'Desligado', value: 1, color: '#57e389', icon: 'mode-normal'},
    {id: 'anc', name: 'Cancelamento de ruído', value: 2, color: '#62a0ea', icon: 'mode-anc', badge: 'ANC'},
    {id: 'transparency', name: 'Transparência', value: 3, color: '#f6d32d', icon: 'mode-ambient', badge: 'TRA'},
    {id: 'adaptive', name: 'Adaptativo', value: 4, color: '#c061cb', icon: 'mode-adaptive', badge: 'ADP'},
];

const hex = h => Uint8Array.from(h.match(/../g).map(x => parseInt(x, 16)));

// handshake, SET_SPECIFIC_FEATURES (sem ele o adaptativo não liga) e pedido de avisos
export const AAP_START = [
    hex('00000400010002000000000000000000'),
    hex('040004004d00d700000000000000'),
    hex('040004000f00ffffffffff'),
];

const CONTROL = [0x04, 0x00, 0x04, 0x00, 0x09, 0x00];
const BATTERY = [0x04, 0x00, 0x04, 0x00, 0x04, 0x00];
const NOISE = 0x0d;
const PART = {0x02: 'right', 0x04: 'left', 0x08: 'case'};
const startsWith = (p, h) => h.every((b, i) => p[i] === b);

const ALLOW_OFF = 0x34;

// Pacotes para trocar de modo. O Desligado só funciona com a opção "Permitir Desligado" ligada nos AirPods
// (fica gravada neles, como no iPhone): ela vai junto, e só quando o Pedro escolhe Desligado.
export function modeCommands(id) {
    const mode = AIRPODS_MODES.find(m => m.id === id);
    if (!mode)
        throw new Error(`modo desconhecido: ${id}`);
    const set = Uint8Array.from([...CONTROL, NOISE, mode.value, 0, 0, 0]);
    return id === 'off' ? [Uint8Array.from([...CONTROL, ALLOW_OFF, 0x01, 0, 0, 0]), set] : [set];
}

// {mode} ou {battery: {left, right, case}} (cada um {level, charging} ou null); null para o resto.
export function parseAap(p) {
    if (startsWith(p, CONTROL) && p[6] === NOISE)
        return (m => (m ? {mode: m.id} : null))(AIRPODS_MODES.find(m => m.value === p[7]));
    if (startsWith(p, BATTERY)) {
        const battery = {left: null, right: null, case: null};
        for (let k = 0; k < p[6]; k++) {
            const [part, , level, state] = p.slice(7 + 5 * k, 12 + 5 * k);
            // estado 0x04 = desconectado (fone no estojo fechado, estojo longe)
            if (PART[part] && state !== 0x04)
                battery[PART[part]] = {level, charging: state === 0x01};
        }
        return {battery};
    }
    return null;
}
