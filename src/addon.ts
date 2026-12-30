import { config } from "../package.json";
import hooks from "./hooks";
import { createZToolkit } from "./utils/ztoolkit";

/** One loaded copy of Zest. During an upgrade there are two for a moment. */
export interface ZestCopy {
  hooks: typeof hooks;
  /** the read-only surface for templates and scripts, see api.ts */
  api: object;
  data: {
    /** false from the moment this copy starts to shut down */
    alive: boolean;
    /** true once every startup step has been started */
    initialized: boolean;
    env: typeof __env__;
    config: typeof config;
    ztoolkit: ZToolkit;
    /** replaceable, so a probe can switch the language */
    locale?: { current: any };
  };
}

export const createCopy = (): ZestCopy => ({
  hooks,
  api: {},
  data: {
    alive: true,
    initialized: false,
    env: __env__,
    config,
    ztoolkit: createZToolkit(),
  },
});
