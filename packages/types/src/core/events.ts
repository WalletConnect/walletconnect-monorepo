import { Logger } from "@walletconnect/logger";
import { ICore } from "./core.js";

export declare namespace EventClientTypes {
  export interface Event {
    eventId: string;
    bundleId: string;
    timestamp: number;
    props: Props;
    addTrace: (trace: string) => void;
    setError: (error: string) => void;
  }

  export interface Props {
    event: string;
    type: string;
    properties: Properties;
  }

  export interface Properties {
    topic: string;
    trace: Trace;
  }

  export type Trace = string[];

  /**
   * Higher-level SDK built on top of core (e.g. WalletKit),
   * reported in the INIT event alongside the core version.
   */
  export interface Sdk {
    name: string;
    version: string;
  }

  export interface InitParams {
    sdk?: Sdk;
  }
}

export abstract class IEventClient {
  public abstract readonly context: string;

  constructor(
    public core: ICore,
    public logger: Logger,
    public telemetryEnabled: boolean,
  ) {}

  /**
   * POSTs one INIT event to pulse.walletconnect.org whether telemetryEnabled
   * is true or false. The body includes client_id, user_agent, and domain.
   * projectId is a query parameter. sdk name and version are included when
   * both are passed.
   */
  public abstract init(params?: EventClientTypes.InitParams): Promise<void>;

  public abstract createEvent(params: {
    event?: "ERROR";
    type?: string;
    properties: {
      topic: string;
      trace: EventClientTypes.Trace;
    };
  }): EventClientTypes.Event;

  public abstract getEvent(params: {
    eventId?: string;
    topic?: string;
  }): EventClientTypes.Event | undefined;

  public abstract deleteEvent(params: { eventId: string }): void;
}
