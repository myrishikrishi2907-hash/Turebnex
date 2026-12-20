import type { ModuleId } from './workspace';

export type AiModelId = 'gemini-helium' | 'gemini-4-hydrogen';
export type AiThinkingLevel = 'low' | 'medium' | 'high';

export type AiCadActionKind =
  | 'create_primitive'
  | 'create_sketch'
  | 'draw_sketch_shape'
  | 'extrude_sketch'
  | 'create_hole'
  | 'update_feature_depth'
  | 'generate_drawing'
  | 'calculate_volume'
  | 'create_assembly'
  | 'explain_model'
  | 'find_dfm_issues'
  | 'delete_object'
  | 'clear_sketch'
  | 'switch_module';

export interface AiCadAction {
  id: string;
  kind: AiCadActionKind;
  title: string;
  description: string;
  destructive?: boolean;
  complex?: boolean;
  params: Record<string, string | number | boolean | undefined>;
}

export interface AiStatusInfo {
  configured: boolean;
  defaultModel: AiModelId;
  supportedModels: { id: AiModelId; label: string }[];
  checkedAt: number;
}
