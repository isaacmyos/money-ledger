// Whether the transparency pages publish scores, ranks and bands. False until Isaac approves the
// criteria (docs/transparency-criteria.md): until then every page shows each state's evidence, the
// criteria and the method, and no score. docs/operations.md says how to flip it. It imports only
// shared/setting.ts, so the end-to-end tests can read it too.
import { setting } from "../../shared/setting.ts";

export const PUBLISH_TRANSPARENCY_SCORES = setting(false);
