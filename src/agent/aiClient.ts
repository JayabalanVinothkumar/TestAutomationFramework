import Anthropic from '@anthropic-ai/sdk';
import { AnthropicBedrockMantle } from '@anthropic-ai/bedrock-sdk';
import { AnthropicVertex } from '@anthropic-ai/vertex-sdk';
import AnthropicFoundry from '@anthropic-ai/foundry-sdk';
import { config } from '../config';

type CreateFn = Anthropic['beta']['messages']['create'];

export interface AiClient {
  create: CreateFn;
  model: string;
  /** Beta features only available on Anthropic's own API (context editing, automatic fallback). */
  firstParty: boolean;
}

/**
 * Claude is available from several places. Pick the one your company already pays for:
 *   anthropic = Anthropic API key (console.anthropic.com)
 *   bedrock   = Amazon Bedrock (AWS credentials)
 *   vertex    = Google Cloud Vertex AI (gcloud login)
 *   foundry   = Microsoft Azure AI Foundry (Foundry resource + key)
 * The framework code is the same for all of them.
 */
export function createAiClient(): AiClient {
  const model = config.AI_MODEL;
  switch (config.AI_PROVIDER) {
    case 'bedrock': {
      const c = new AnthropicBedrockMantle({ awsRegion: process.env.AWS_REGION });
      return { create: c.beta.messages.create.bind(c.beta.messages) as CreateFn, model: model.startsWith('anthropic.') ? model : `anthropic.${model}`, firstParty: false };
    }
    case 'vertex': {
      const c = new AnthropicVertex({ region: process.env.CLOUD_ML_REGION ?? 'global', projectId: process.env.ANTHROPIC_VERTEX_PROJECT_ID });
      return { create: c.beta.messages.create.bind(c.beta.messages) as unknown as CreateFn, model, firstParty: false };
    }
    case 'foundry': {
      const c = new AnthropicFoundry();
      return { create: c.beta.messages.create.bind(c.beta.messages) as CreateFn, model, firstParty: false };
    }
    default: {
      if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
        throw new Error(
          'No AI access configured. Set ANTHROPIC_API_KEY in .env, or choose AI_PROVIDER=bedrock|vertex|foundry. ' +
            'Steps that already have a recording still run without AI (RUN_MODE=replay).',
        );
      }
      const c = new Anthropic();
      return { create: c.beta.messages.create.bind(c.beta.messages), model, firstParty: true };
    }
  }
}
