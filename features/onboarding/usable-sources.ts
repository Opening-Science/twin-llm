import {
  KNOWLEDGE_SOURCE_GROUPS,
  type KnowledgeSourceGroup,
  type KnowledgeSourceId,
} from "@/infrastructure/knowledge-sources";

/**
 * The sources step lists only what chat can use on this machine: a group
 * keeps its usable sources, and a group with none is left out. What is left
 * out is counted for one quiet line, never shown as greyed-out rows
 * (plans/ecosystem.md, "Hide what isn't here").
 */
export const usableSourceGroups = (
  available: (id: KnowledgeSourceId) => boolean,
  groups: readonly KnowledgeSourceGroup[] = KNOWLEDGE_SOURCE_GROUPS,
): Readonly<{ groups: readonly KnowledgeSourceGroup[]; hidden: number }> => {
  const shown = groups
    .map((group) => ({
      ...group,
      sources: group.sources.filter((source) => available(source.id)),
    }))
    .filter((group) => group.sources.length > 0);
  const total = groups.reduce((sum, group) => sum + group.sources.length, 0);
  const kept = shown.reduce((sum, group) => sum + group.sources.length, 0);
  return { groups: shown, hidden: total - kept };
};

/** The one line for sources this machine cannot use yet. */
export const HIDDEN_SOURCES_NOTE =
  "More sources show here once they're set up on this machine.";
