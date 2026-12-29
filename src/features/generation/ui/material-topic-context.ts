import { createContext } from "react";

/**
 * With "Dari materi" the topic belongs to the material selection, not to the URL: the picker shows
 * and changes this one, and keeps its own choice for "Topik kurikulum".
 */
export const MaterialTopicContext = createContext<{
  topicKey: string | null;
  choose: (topicKey: string | null) => void;
} | null>(null);
