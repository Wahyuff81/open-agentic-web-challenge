// Registers Check Stock's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names
// in "actions.agentTools" become model tools, called website_<name>.
//
// Each action wraps a method on App.page, the page object script.js exports, so
// the assistant and the page's own buttons share one set of rules. This module
// imports script.js by the same URL index.html loads it from, so both use the
// same page state.
import { App } from "./script.js";

/**
 * Describes Check Stock's operations as actions the agents can call.
 *
 * The runtime checks arguments against inputSchema before execute runs.
 * Operations refuse bad input by returning {ok: false, reason, field} and
 * change nothing then. The two checks are reads; adding to the basket is a
 * reversible write the visitor can undo on the page.
 */
class SiteActions {
  /**
   * Register every site action with the runtime.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(SiteActions.readStateAction());
    actions.register(SiteActions.checkStockAction());
    actions.register(SiteActions.addToBasketAction());
  }

  /**
   * Describe the read action that returns the page's facts and current state.
   *
   * :return: The action definition.
   */
  static readStateAction() {
    return {
      name: "get_stock_state",
      description: "Read what Check Stock does, its 3 how-it-works steps, the 12 popular tokenized stocks with their contract addresses, the visitor's basket (count and items only), the last check result if any, and the page's links (CoinGecko, DexScreener, GoPlus, BaseScan, Stocks On Chain). Call it before answering about what this site can and cannot do, and again in each turn that needs it: the visitor can also use the page.",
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
   * Describe the read that checks one tokenized stock on Base.
   *
   * :return: The action definition.
   */
  static checkStockAction() {
    return {
      name: "check_stock",
      description: "Check one tokenized stock on Base by its contract address and return its price, verified issuer, safety verdict with checklist, holders and links. Call it when the visitor asks about a stock token. The address must come from the visitor or from website_get_stock_state; never invent one. Returns {ok: true, ...} with the facts, or {ok: false, reason} when the address is invalid. Changes nothing except showing the result on the page, as the page's own Check button does.",
      effect: "read",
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
      execute: SiteActions.checkStock,
    };
  }

  /**
   * Check the stock through the page's own check function.
   *
   * :param args: The validated arguments with the contract address.
   * :return: The check result JSON, or a refusal.
   */
  static checkStock(args) {
    return App.page.checkStock(args.address);
  }

  /**
   * Describe the reversible write that adds a stock to the basket.
   *
   * :return: The action definition.
   */
  static addToBasketAction() {
    return {
      name: "add_to_basket",
      description: "Call it only when the visitor asks, with an address from website_check_stock. Adds that stock to the visitor's basket, saved only in their browser, keeping the rest. Returns the updated basket, or ok false with a reason when the address is invalid or the stock is already in the basket. Does not buy anything.",
      // "write" runs immediately. Use it only for changes the visitor can undo on the page.
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["address"],
        properties: {
          address: {
            type: "string",
            minLength: 42,
            maxLength: 42,
            description: "Base contract address from website_check_stock.",
          },
          amount: {
            type: "integer",
            minimum: 1,
            maximum: 1000000,
            description: "How many to track. Leave it out for 1.",
          },
        },
      },
      execute: SiteActions.addToBasket,
    };
  }

  /**
   * Add the stock through the page's own basket function.
   *
   * :param args: The validated arguments with address and optional amount.
   * :return: The updated basket, or a refusal.
   */
  static addToBasket(args) {
    return App.page.addToBasket(args.address, args.amount === undefined ? 1 : args.amount);
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
