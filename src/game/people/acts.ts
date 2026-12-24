/** Gerakan di clips-warga.bin; dibuat oleh tabel WARGA di tools/models/people.py. */
export type Act =
  | "sip" | "cup" | "laugh" | "guffaw" | "tell" | "chatter" | "argue" | "hear" | "nodding" | "ponder" | "umbrella" | "wait" | "shift" | "scratch" | "yawn" | "stretch" | "dust" | "snap"
  | "present" | "serve" | "give" | "take" | "invite" | "sitLook" | "table" | "tableThink" | "tableEasy" | "walk2" | "walk3" | "walkSlow" | "call" | "callHear" | "bag" | "crouch" | "crouchTalk" | "sit";

/** Cara bicara, dari yang tenang sampai yang bersemangat, dan cara mendengarkan. */
export const TALKS: readonly Act[] = ["tell", "chatter", "argue"];
export const LISTENS: readonly Act[] = ["hear", "nodding"];
/** Gerak kecil orang yang berdiri menunggu. */
export const FIDGETS: readonly Act[] = ["scratch", "dust", "ponder", "stretch", "yawn"];
