/** Grup tabrakan Rapier: 16 bit atas = keanggotaan, 16 bit bawah = filter. */
const GROUND = 0b00001;
const WALL = 0b00010;
const CAR = 0b00100;
const PERSON = 0b01000;
/** Kendaraan warga dan kendaraan parkir. */
const TRAFFIC = 0b10000;
/** Benda jalan yang sudah roboh. */
const PROP = 0b100000;

const pack = (member: number, filter: number) => (member << 16) | filter;

export const GROUND_GROUPS = pack(GROUND, CAR | PERSON | TRAFFIC | PROP);
export const WALL_GROUPS = pack(WALL, CAR | PERSON | TRAFFIC | PROP);
export const CAR_GROUPS = pack(CAR, GROUND | WALL | PERSON | TRAFFIC | CAR | PROP);
export const PERSON_GROUPS = pack(PERSON, GROUND | WALL | CAR | TRAFFIC);
/** Badan yang sudah tergeletak: tidak lagi mengganjal kolong kendaraan. */
export const FALLEN_GROUPS = pack(PERSON, GROUND | WALL);
export const TRAFFIC_GROUPS = pack(TRAFFIC, GROUND | WALL | CAR | PERSON | TRAFFIC | PROP);
export const PROP_GROUPS = pack(PROP, GROUND | WALL | CAR | TRAFFIC | PROP);
/** Sinar roda hanya boleh mengenai permukaan jalan, bukan tembok atau pohon. */
export const WHEEL_RAY_GROUPS = pack(CAR, GROUND);
/** Sinar telapak kaki dan sinar penghalang untuk orang. */
export const FEET_RAY_GROUPS = pack(PERSON, GROUND);
export const BLOCK_RAY_GROUPS = pack(PERSON, WALL);
