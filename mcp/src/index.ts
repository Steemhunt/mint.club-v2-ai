#!/usr/bin/env node

import { execFileSync } from 'child_process';
import { existsSync, realpathSync } from 'node:fs';
import { createRequire } from 'module';
import { pathToFileURL } from 'url';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';

const require = createRequire(import.meta.url);
declare const __VERSION__: string;

const version = typeof __VERSION__ === 'string' ? __VERSION__ : '0.0.0-dev';

interface ChainRegistryData {
  chains: readonly { key: string }[];
}

const chainRegistry = require(
  '@mint.club/v2-cli/chain-registry.json',
) as ChainRegistryData;

export const SUPPORTED_CHAINS = Object.freeze(
  chainRegistry.chains.map(({ key }) => key),
);

type SupportedChain = string;

const CHAIN_PROPERTY = {
  type: 'string',
  enum: SUPPORTED_CHAINS,
  description: 'Chain to use',
} as const;

const READ_CHAIN_PROPERTY = {
  ...CHAIN_PROPERTY,
  default: 'base',
} as const;

const tokenProperty = {
  type: 'string',
  description: 'Token address or chain-local symbol',
} as const;

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
} as const;

const WRITE_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
  openWorldHint: true,
} as const;

const CONFIRM_PROPERTY = {
  type: 'boolean',
  const: true,
  description: 'Set to true only after the user explicitly confirms broadcast',
} as const;

export const TOOL_DEFINITIONS = [
  {
    name: 'token_info',
    description:
      'Get Mint Club V2 token supply, reserve, bonding curve, price, and USD values',
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object' as const,
      properties: { chain: READ_CHAIN_PROPERTY, token: tokenProperty },
      required: ['token'],
    },
  },
  {
    name: 'token_price',
    description: 'Get a Mint Club token price in its reserve token and USD',
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object' as const,
      properties: { chain: READ_CHAIN_PROPERTY, token: tokenProperty },
      required: ['token'],
    },
  },
  {
    name: 'wallet_balance',
    description: 'Get the configured wallet address and chain-local balances',
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object' as const,
      properties: { chain: READ_CHAIN_PROPERTY },
    },
  },
  {
    name: 'buy_token',
    description: 'Mint tokens with the Bond reserve ERC-20',
    annotations: WRITE_ANNOTATIONS,
    inputSchema: {
      type: 'object' as const,
      properties: {
        chain: CHAIN_PROPERTY,
        token: tokenProperty,
        amount: { type: 'string', description: 'Exact tokens to mint' },
        maxCost: {
          type: 'string',
          description: 'Maximum reserve-token cost (optional)',
        },
        confirm: CONFIRM_PROPERTY,
      },
      required: ['chain', 'token', 'amount', 'confirm'],
    },
  },
  {
    name: 'sell_token',
    description: 'Burn tokens for the Bond reserve ERC-20',
    annotations: WRITE_ANNOTATIONS,
    inputSchema: {
      type: 'object' as const,
      properties: {
        chain: CHAIN_PROPERTY,
        token: tokenProperty,
        amount: { type: 'string', description: 'Exact tokens to burn' },
        minRefund: {
          type: 'string',
          description: 'Minimum reserve-token refund (optional)',
        },
        confirm: CONFIRM_PROPERTY,
      },
      required: ['chain', 'token', 'amount', 'confirm'],
    },
  },
  {
    name: 'zap_buy',
    description:
      'Mint a Mint Club token from an exact amount of a routed native/ERC-20 asset via MCV2_ZapV2',
    annotations: WRITE_ANNOTATIONS,
    inputSchema: {
      type: 'object' as const,
      properties: {
        chain: CHAIN_PROPERTY,
        token: tokenProperty,
        inputToken: {
          ...tokenProperty,
          description: 'Exact-input token address or chain-local symbol',
        },
        inputAmount: {
          type: 'string',
          description: 'Exact input-token amount',
        },
        minTokens: {
          type: 'string',
          description: 'Minimum Mint Club tokens to receive (optional)',
        },
        slippage: {
          type: 'string',
          description: 'Route and token-output slippage percent',
          default: '1',
        },
        confirm: CONFIRM_PROPERTY,
      },
      required: ['chain', 'token', 'inputToken', 'inputAmount', 'confirm'],
    },
  },
  {
    name: 'zap_sell',
    description:
      'Burn a Mint Club token into a routed native/ERC-20 output asset via MCV2_ZapV2',
    annotations: WRITE_ANNOTATIONS,
    inputSchema: {
      type: 'object' as const,
      properties: {
        chain: CHAIN_PROPERTY,
        token: tokenProperty,
        amount: { type: 'string', description: 'Exact tokens to burn' },
        outputToken: {
          ...tokenProperty,
          description: 'Output token address or chain-local symbol',
        },
        minOutput: {
          type: 'string',
          description: 'Minimum output-token amount (optional)',
        },
        slippage: {
          type: 'string',
          description: 'Route slippage percent',
          default: '1',
        },
        confirm: CONFIRM_PROPERTY,
      },
      required: ['chain', 'token', 'amount', 'outputToken', 'confirm'],
    },
  },
  {
    name: 'send_token',
    description: 'Send native currency or an ERC-20 token',
    annotations: WRITE_ANNOTATIONS,
    inputSchema: {
      type: 'object' as const,
      properties: {
        chain: CHAIN_PROPERTY,
        to: { type: 'string', description: 'Recipient address' },
        amount: { type: 'string', description: 'Amount to send' },
        token: {
          type: 'string',
          description:
            'ERC-20 symbol/address, or the literal NATIVE for native currency',
        },
        confirm: CONFIRM_PROPERTY,
      },
      required: ['chain', 'to', 'amount', 'token', 'confirm'],
    },
  },
  {
    name: 'create_token',
    description: 'Create a new ERC-20 Mint Club V2 bonding curve token',
    annotations: WRITE_ANNOTATIONS,
    inputSchema: {
      type: 'object' as const,
      properties: {
        chain: CHAIN_PROPERTY,
        name: { type: 'string', description: 'Token name' },
        symbol: { type: 'string', description: 'Token symbol' },
        reserve: {
          type: 'string',
          description: 'Reserve token address or chain-local symbol',
        },
        maxSupply: { type: 'string', description: 'Maximum supply' },
        curve: {
          type: 'string',
          enum: ['linear', 'exponential', 'logarithmic', 'flat'],
          description: 'Curve preset',
        },
        initialPrice: { type: 'string', description: 'Starting price' },
        finalPrice: { type: 'string', description: 'Final price' },
        confirm: CONFIRM_PROPERTY,
      },
      required: [
        'chain',
        'name',
        'symbol',
        'reserve',
        'maxSupply',
        'curve',
        'initialPrice',
        'finalPrice',
        'confirm',
      ],
    },
  },
] as const;

type ToolName = (typeof TOOL_DEFINITIONS)[number]['name'];
type ToolArguments = Record<string, unknown> | undefined;

const READ_TOOLS = new Set<ToolName>([
  'token_info',
  'token_price',
  'wallet_balance',
]);

function requiredString(args: ToolArguments, key: string): string {
  const value = args?.[key];
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`Missing required argument: ${key}`);
  }
  return value;
}

function optionalString(args: ToolArguments, key: string): string | undefined {
  const value = args?.[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'string') throw new Error(`${key} must be a string`);
  return value;
}

function requireConfirmation(args: ToolArguments): void {
  if (args?.confirm !== true) {
    throw new Error('confirm must be true before a transaction can be broadcast');
  }
}

function selectedChain(
  args: ToolArguments,
  requireExplicit: boolean,
): SupportedChain {
  const chain = args?.chain;
  if (chain === undefined) {
    if (requireExplicit) throw new Error('Missing required argument: chain');
    return 'base';
  }
  if (
    typeof chain !== 'string' ||
    !SUPPORTED_CHAINS.includes(chain as SupportedChain)
  ) {
    throw new Error(`Unsupported chain: ${String(chain)}`);
  }
  return chain as SupportedChain;
}

function appendOption(
  argv: string[],
  flag: string,
  value: string | undefined,
): void {
  if (value !== undefined) argv.push(flag, value);
}

export function buildCliArgs(
  tool: ToolName,
  args: ToolArguments,
): string[] {
  const argv = ['--chain', selectedChain(args, !READ_TOOLS.has(tool))];

  switch (tool) {
    case 'token_info':
      return [...argv, 'info', requiredString(args, 'token')];
    case 'token_price':
      return [...argv, 'price', requiredString(args, 'token')];
    case 'wallet_balance':
      return [...argv, 'wallet'];
    case 'buy_token': {
      requireConfirmation(args);
      argv.push(
        'buy',
        requiredString(args, 'token'),
        '--amount',
        requiredString(args, 'amount'),
      );
      appendOption(argv, '--max-cost', optionalString(args, 'maxCost'));
      argv.push('--yes');
      return argv;
    }
    case 'sell_token': {
      requireConfirmation(args);
      argv.push(
        'sell',
        requiredString(args, 'token'),
        '--amount',
        requiredString(args, 'amount'),
      );
      appendOption(argv, '--min-refund', optionalString(args, 'minRefund'));
      argv.push('--yes');
      return argv;
    }
    case 'zap_buy': {
      requireConfirmation(args);
      argv.push(
        'zap-buy',
        requiredString(args, 'token'),
        '--input-token',
        requiredString(args, 'inputToken'),
        '--input-amount',
        requiredString(args, 'inputAmount'),
      );
      appendOption(argv, '--min-tokens', optionalString(args, 'minTokens'));
      appendOption(argv, '--slippage', optionalString(args, 'slippage'));
      argv.push('--yes');
      return argv;
    }
    case 'zap_sell': {
      requireConfirmation(args);
      argv.push(
        'zap-sell',
        requiredString(args, 'token'),
        '--amount',
        requiredString(args, 'amount'),
        '--output-token',
        requiredString(args, 'outputToken'),
      );
      appendOption(argv, '--min-output', optionalString(args, 'minOutput'));
      appendOption(argv, '--slippage', optionalString(args, 'slippage'));
      argv.push('--yes');
      return argv;
    }
    case 'send_token': {
      requireConfirmation(args);
      argv.push(
        'send',
        requiredString(args, 'to'),
        '--amount',
        requiredString(args, 'amount'),
        '--token',
        requiredString(args, 'token'),
      );
      argv.push('--yes');
      return argv;
    }
    case 'create_token': {
      requireConfirmation(args);
      argv.push(
        'create',
        '--name',
        requiredString(args, 'name'),
        '--symbol',
        requiredString(args, 'symbol'),
        '--reserve',
        requiredString(args, 'reserve'),
        '--max-supply',
        requiredString(args, 'maxSupply'),
        '--curve',
        requiredString(args, 'curve'),
        '--initial-price',
        requiredString(args, 'initialPrice'),
        '--final-price',
        requiredString(args, 'finalPrice'),
        '--yes',
      );
      return argv;
    }
  }
}

export function resolveCliInvocation(argv: string[]): {
  command: string;
  args: string[];
} {
  const override = process.env.MINTCLUB_CLI;
  if (override) return { command: override, args: argv };

  try {
    const cliEntrypoint = require.resolve('@mint.club/v2-cli');
    return { command: process.execPath, args: [cliEntrypoint, ...argv] };
  } catch {
    throw new Error(
      'Reinstall @mint.club/v2-mcp with its required @mint.club/v2-cli dependency',
    );
  }
}

export function runCli(argv: string[]): string {
  try {
    const invocation = resolveCliInvocation(argv);
    return execFileSync(invocation.command, invocation.args, {
      encoding: 'utf8',
      timeout: 300_000,
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch (error) {
    const failure = error as {
      message?: string;
      stdout?: Buffer | string;
      stderr?: Buffer | string;
    };
    const stdout = failure.stdout?.toString().trim();
    const stderr = failure.stderr?.toString().trim();
    throw new Error(
      [stdout, stderr || failure.message || 'Mint Club CLI failed']
        .filter(Boolean)
        .join('\n'),
    );
  }
}

export function createServer(execute = runCli): Server {
  const server = new Server(
    { name: 'mintclub', version },
    { capabilities: { tools: {} } },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: [...TOOL_DEFINITIONS],
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    try {
      const definition = TOOL_DEFINITIONS.find((tool) => tool.name === name);
      if (!definition) {
        return {
          content: [{ type: 'text' as const, text: `Unknown tool: ${name}` }],
          isError: true,
        };
      }
      const output = execute(buildCliArgs(definition.name, args));
      return { content: [{ type: 'text' as const, text: output }] };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        content: [{ type: 'text' as const, text: `Error: ${message}` }],
        isError: true,
      };
    }
  });

  return server;
}

export function createSandboxServer(): Server {
  return createServer();
}

async function main() {
  const server = createServer();
  await server.connect(new StdioServerTransport());
  console.error('Mint Club MCP server running on stdio');
}

// npm starts this executable through a .bin symlink. Node resolves the module URL.
const entrypoint = process.argv[1] && existsSync(process.argv[1])
  ? pathToFileURL(realpathSync(process.argv[1])).href
  : undefined;
if (!process.env.SMITHERY_SCAN && entrypoint === import.meta.url) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
