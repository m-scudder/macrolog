export type LlmUsage = {
  inputTokens?: number;
  outputTokens?: number;
  costUsd?: number;
};

export type LlmRawResult = {
  /** Unvalidated JSON returned by the model. */
  json: unknown;
  usage: LlmUsage;
};

/** One implementation per provider. Swapping providers means adding one file. */
export interface LlmProvider {
  readonly name: string;
  readonly model: string;
  parseMeal(input: { system: string; user: string; jsonSchema: object }): Promise<LlmRawResult>;
}
