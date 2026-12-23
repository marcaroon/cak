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
  const outfit = new Outfit(id, await loadPerson(id, sex, motions, true));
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

  preview(character: Character) {
    return loadOutfit(this.motions, { character, style: "original" });
  }

  wear(next: Outfit) {
    const previous = this.active;
    this.onChange?.(next.model);
    this.active = next;
    disposePerson(previous.model);
    return saveAppearance({ character: next.character, style: next.style });
  }
}
