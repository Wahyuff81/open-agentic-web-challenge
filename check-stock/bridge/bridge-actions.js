// The actions Check Stock shares with other agent sites, through its action
// bridge. The build names this file in bridge/agent-manifest.json. When another
// site's assistant calls this site, the bridge loads it in a hidden frame on
// this site's origin, which has no page. So it imports only stock-data.js: the
// pure fetch-and-check code, which reads no page and changes nothing.
//
// The shared check_stock read returns only facts the public page already shows
// for a public contract address, so it is shared with every site ("*"), as the
// site owner confirmed at the build checkpoint on 7 Dec 2026. It reads no
// basket: a basket belongs to one visitor.
import { checkStockData } from "../stock-data.js";

/**
 * Shares Check Stock's read with the partner sites that call its network.
 *
 * A partner's agent calls it from the partner's page. The read runs here, in a
 * hidden frame on this site's origin, with this site's own code. Nothing here
 * can see the page or what one visitor did on it, such as their basket.
 */
class BridgeActions {
  /**
   * Every site on the web, for a read that returns only what the public page
   * shows. Confirmed by the site owner at the checkpoint: the check returns
   * public facts for a public contract address.
   */
  static EVERY_SITE = ["*"];

  /**
   * Register the shared read.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(BridgeActions.checkStockAction());
  }

  /**
   * Describe the shared read that checks one tokenized stock on Base.
   *
   * :return: The action definition.
   */
  static checkStockAction() {
    return {
      // The page's own action has the same name and input, so the network's
      // instructions fit both.
      name: "check_stock",
      description: "Check one tokenized stock on Base by its contract address and return its price, verified issuer, safety verdict with checklist, holders and links. The address must come from the visitor. Returns {ok: true, ...} with the facts, or {ok: false, reason} when the address is invalid. Changes nothing.",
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
            minLength: 42,
            maxLength: 42,
            description: "Base contract address, 0x followed by 40 hexadecimal characters, from the visitor. A wallet address is not a token contract address.",
          },
        },
      },
      execute: BridgeActions.checkStock,
    };
  }

  /**
   * Check the stock with the site's own data code, without a page.
   *
   * :param args: The validated arguments with the contract address.
   * :return: A promise of the check result JSON.
   */
  static async checkStock(args) {
    return checkStockData(args.address, {});
  }
}

// The bridge calls the module's registerActions export.
export const registerActions = BridgeActions.registerActions;
