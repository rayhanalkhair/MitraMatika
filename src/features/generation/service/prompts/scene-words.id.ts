// Asked for only when the request wants decorative pictures: the model picks the scene from the
// fixed list, so that nothing it wrote itself reaches the picture service.
import { SCENE_WORDS } from "@/lib/scene-words";

export const SCENE_WORDS_VERSION = "scene-words.id@2";

export const SCENE_WORDS_RULE = `- Isi field "scene_words" di setiap objek soal (field tambahan yang diizinkan): 1 sampai 3 kata
  yang menggambarkan tempat atau benda dalam cerita soal itu, dipilih HANYA dari daftar ini:
  ${SCENE_WORDS.join(", ")}. Pilih hanya kata yang tertulis di stem_md. Soal tanpa cerita (hanya
  angka, rumus, atau bangun) tidak diberi gambar: tulis []. Bila tidak ada yang cocok, tulis [].`;
