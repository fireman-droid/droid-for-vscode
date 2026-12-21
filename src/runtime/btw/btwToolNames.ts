export const BTW_ANALYSIS_TOOL_NAMES = ['run_javascript', 'git_query'] as const;
export type BtwAnalysisToolName = (typeof BTW_ANALYSIS_TOOL_NAMES)[number];

/** Droid CLI has named MCP tools as `<server>__<tool>` and, in older builds, `<server>___<tool>`. */
export function matchBtwAnalysisToolName(
  candidate: string, serverName: string,
): BtwAnalysisToolName | null {
  for (const toolName of BTW_ANALYSIS_TOOL_NAMES) {
    if (candidate === `${serverName}__${toolName}` || candidate === `${serverName}___${toolName}`) {
      return toolName;
    }
  }
  return null;
}

export function btwAnalysisToolKind(name: string): 'analysis' | 'git' | null {
  const match = /^btw-[a-f0-9]{24}_{2,3}(run_javascript|git_query)$/.exec(name);
  if (match === null) return null;
  return match[1] === 'run_javascript' ? 'analysis' : 'git';
}
