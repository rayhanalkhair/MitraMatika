// The stimulus of a set (D-051), printed once above its questions on the paper and the solutions.
import type { StimulusKind } from "@/features/question-types/stimulus";
import type { ExportFigure } from "../document-model";

export interface ExportStimulus {
  heading: string;
  /** How many questions in a row share it, this one first. */
  questions: number;
  bodyMd: string;
  figure?: ExportFigure;
}

const LEADS: Record<StimulusKind, string> = {
  text: "Bacalah teks berikut",
  table: "Perhatikan tabel berikut",
  figure: "Perhatikan gambar berikut",
};

/** "Bacalah teks berikut untuk menjawab soal nomor 5-8." (an en dash in the print). */
export function stimulusHeading(kind: StimulusKind, from: number, to: number): string {
  const numbers = from === to ? String(from) : `${String(from)}–${String(to)}`;
  return `${LEADS[kind]} untuk menjawab soal nomor ${numbers}.`;
}
