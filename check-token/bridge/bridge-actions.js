// The actions Check Token shares with other agent sites, through its action
// bridge. The build names this file in bridge/agent-manifest.json. When another
// site's assistant calls this site, the bridge loads it in a hidden frame on
// this site's origin, which has no page. So it imports only token-data.js: the
// pure fetch-and-score code, which reads no page and changes nothing.
//
// The shared check_token read returns only facts the public page already shows
// for a public mint address, so it is shared with every site ("*"), as the
// site owner confirmed at the build checkpoint on 7 Dec 2026. It runs without
// the visitor's CoinGecko key: the key stays in the visitor's own browser.
import { checkTokenData } from "../token-data.js";

/**
 * Shares Check Token's read with the partner sites that call its network.
 *
 * A partner's agent calls it from the partner's page. The read runs here, in a
 * hidden frame on this site's origin, with this site's own code. Nothing here
 * can see the page or what one visitor did on it, such as a saved API key.
 */
class BridgeActions {
  /**
   * Every site on the web, for a read that returns only what the public page
   * shows. Confirmed by the site owner at the checkpoint: the check returns
   * public facts for a public mint address, and runs without the visitor's key.
   */
  static EVERY_SITE = ["*"];

  /**
   * Register the shared read.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(BridgeActions.checkTokenAction());
  }

  /**
   * Describe the shared read that checks one Solana token.
   *
   * :return: The action definition.
   */
  static checkTokenAction() {
    return {
      // The page's own action has the same name and input, so the network's
      // instructions fit both.
      name: "check_token",
      description: "Check one Solana token by its mint address and return its price, liquidity, top holders, safety score with verdict and checklist, largest pools and links. The address must come from the visitor. Returns {ok: true, ...} with the facts, or {ok: false, reason} when the address is invalid, is not a token, or the data could not be loaded — never a score for data that failed to load. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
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
      execute: BridgeActions.checkToken,
    };
  }

  /**
   * Check the token with the site's own data code, without a page or a key.
   *
   * :param args: The validated arguments with the mint address.
   * :return: A promise of the check result JSON.
   */
  static async checkToken(args) {
    return checkTokenData(args.address, {});
  }
}

// The bridge calls the module's registerActions export.
export const registerActions = BridgeActions.registerActions;
