// Registers Check Token's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names
// in "actions.agentTools" become model tools, called website_<name>.
//
// Each action wraps a method on App.page, the page object script.js exports, so
// the assistant and the page's own buttons share one set of rules. This module
// imports script.js by the same URL index.html loads it from, so both use the
// same page state.
import { App } from "./script.js";

/**
 * Describes Check Token's operations as actions the agents can call.
 *
 * The runtime checks arguments against inputSchema before execute runs.
 * Operations refuse bad input by returning {ok: false, reason, field} and
 * change nothing then. Both actions are reads: checking only fetches public
 * data and renders results, the same as the visitor pressing the page's own
 * Check button.
 */
class SiteActions {
  /**
   * Register every site action with the runtime.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(SiteActions.readStateAction());
    actions.register(SiteActions.checkTokenAction());
  }

  /**
   * Describe the read action that returns the page's facts and current state.
   *
   * :return: The action definition.
   */
  static readStateAction() {
    return {
      name: "get_token_state",
      description: "Read what Check Token does, its 3 how-it-works steps, the 4 example tokens with their mint addresses, whether a CoinGecko API key is saved (true or false only, never the key), the last check result if any, and the page's links (CoinGecko, DexScreener, Solscan). Call it before answering about what this site can and cannot do, and again in each turn that needs it: the visitor can also use the page.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: SiteActions.readState,
    };
  }

  /**
   * Return a fresh copy of the page state.
   *
   * :return: The page state as plain JSON data.
   */
  static readState() {
    return App.page.getState();
  }

  /**
   * Describe the read that checks one Solana token by its mint address.
   *
   * :return: The action definition.
   */
  static checkTokenAction() {
    return {
      name: "check_token",
      description: "Check one Solana token by its mint address and return its price, liquidity, top holders, safety score with verdict and checklist, largest pools and links. Call it when the visitor asks about a token. The address must come from the visitor or from website_get_token_state; never invent one. Returns {ok: true, ...} with the facts, or {ok: false, reason} when the address is invalid, is not a token, or the data could not be loaded — never a score for data that failed to load. Changes nothing except showing the result on the page, as the page's own Check button does.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["address"],
        properties: {
          address: {
            type: "string",
            minLength: 32,
            maxLength: 44,
            description: "Solana token mint address, 32–44 base58 characters, from the visitor. A wallet address is not a token mint address.",
          },
        },
      },
      execute: SiteActions.checkToken,
    };
  }

  /**
   * Check the token through the page's own check function.
   *
   * :param args: The validated arguments with the mint address.
   * :return: The check result JSON, or a refusal.
   */
  static checkToken(args) {
    return App.page.checkToken(args.address);
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
