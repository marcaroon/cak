import type { MeshStandardMaterial, SkinnedMesh, Texture } from "three";
import { disposePerson, loadPerson, type PersonModel } from "../people/models";
import type { MotionLibrary } from "../people/motion";
import { CHARACTERS, DEFAULT_LOOK, readAppearance, saveAppearance, type Appearance, type Character, type Style } from "./appearance";
import { dye } from "./fabric";

/** Setiap pratinjau punya material sendiri, terpisah dari warga dan pemain aktif. */
export class Outfit {
  private readonly texture: Texture;
  private readonly original: HTMLImageElement;
  style: Style = "original";

  constructor(readonly character: Character, readonly model: PersonModel) {
    const mesh = model.scene.getObjectByProperty("isSkinnedMesh", true) as SkinnedMesh;
    this.texture = (mesh.material as MeshStandardMaterial).map!;
    this.original = this.texture.image as HTMLImageElement;
  }

  dress(style: Style) {
    if (this.style === style) return;
    const image = this.original;
    if (style === "original") {
      this.texture.image = image;
    } else {
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(image, 0, 0);
      const tile = ctx.getImageData(0, 0, 1024, 1024);
      dye(tile.data, this.character, style);
      ctx.putImageData(tile, 0, 0);
      this.texture.image = canvas;
    }
    this.texture.needsUpdate = true;
    this.style = style;
  }
}

async function loadOutfit(motions: MotionLibrary, look: Appearance) {
  const { id, sex } = CHARACTERS.find((c) => c.id === look.character)!;
  const outfit = new Outfit(id, await loadPerson(id, sex, motions, true, true));
  try {
    outfit.dress(look.style);
    return outfit;
  } catch (error) {
    disposePerson(outfit.model);
    throw error;
  }
}

export class Wardrobe {
  onChange?: (model: PersonModel) => void;
  /** Calon karakter yang sedang dicoba di menu, atau null bila tidak ada. */
  onFit?: (model: PersonModel | null) => void;
  private fitting: Outfit | null = null;
  private fits = 0;

  private constructor(private motions: MotionLibrary, public active: Outfit) {}

  static async load(motions: MotionLibrary) {
    const look = readAppearance();
    try {
      return new Wardrobe(motions, await loadOutfit(motions, look));
    } catch (error) {
      if (look.character === "player" && look.style === "original") throw error;
      // Gangguan sementara tidak menghapus pilihan yang sudah tersimpan.
      return new Wardrobe(motions, await loadOutfit(motions, DEFAULT_LOOK));
    }
  }

  /**
   * Cobakan pilihan ini. Karakter lama tetap tampil sampai penggantinya siap.
   * Mengembalikan false bila sementara itu pemain sudah memilih yang lain.
   */
  async fit(look: Appearance): Promise<boolean> {
    const turn = ++this.fits;
    if (this.fitting?.character !== look.character) {
      let next: Outfit;
      try {
        next = await loadOutfit(this.motions, look);
      } catch (error) {
        if (turn !== this.fits) return false;
        throw error;
      }
      if (turn !== this.fits) {
        disposePerson(next.model);
        return false;
      }
      const old = this.fitting;
      this.fitting = next;
      this.onFit?.(next.model);
      if (old) disposePerson(old.model);
    }
    this.fitting!.dress(look.style);
    return true;
  }

  /** Batalkan percobaan tanpa mengubah karakter yang dipakai. */
  unfit(): void {
    this.fits++;
    this.onFit?.(null);
    if (this.fitting) disposePerson(this.fitting.model);
    this.fitting = null;
  }

  /** Pakai yang sedang dicoba. Mengembalikan false bila pilihannya gagal disimpan. */
  wear(): boolean {
    const next = this.fitting;
    if (!next) return true;
    const previous = this.active;
    this.fitting = null;
    this.fits++;
    this.onFit?.(null);
    this.onChange?.(next.model);
    this.active = next;
    disposePerson(previous.model);
    return saveAppearance({ character: next.character, style: next.style });
  }
}
