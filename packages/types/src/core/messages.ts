import { Logger } from "@walletconnect/logger";
import { ICore } from "./core.js";

export type MessageRecord = Record<string, string>;

/** How an inbound message was delivered: the Relay's envelope tag, and the transport. */
export interface MessageDelivery {
  tag?: number;
  transportType?: "relay" | "link_mode";
}

export abstract class IMessageTracker {
  public abstract messages: Map<string, MessageRecord>;
  public abstract messagesWithoutClientAck: Map<string, MessageRecord>;

  public abstract name: string;

  public abstract readonly context: string;

  constructor(
    public logger: Logger,
    public core: ICore,
  ) {}

  public abstract init(): Promise<void>;

  public abstract set(
    topic: string,
    message: string,
    direction?: "inbound" | "outbound",
    /** How an inbound message was delivered, kept until the client acks it. */
    delivery?: MessageDelivery,
  ): Promise<string>;

  public abstract get(topic: string): MessageRecord;

  public abstract getWithoutAck(topics: string[]): Record<string, string[]>;

  /**
   * How an inbound message the client hasn't acked yet was delivered (its envelope tag and
   * transport), so a replay after a restart is checked like the original delivery.
   */
  public abstract getDelivery(topic: string, message: string): MessageDelivery | undefined;

  public abstract has(topic: string, message: string): boolean;

  public abstract del(topic: string): Promise<void>;

  public abstract ack(topic: string, message: string): Promise<void>;
}
