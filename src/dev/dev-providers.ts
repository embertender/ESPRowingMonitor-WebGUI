import { EnvironmentProviders, Provider } from "@angular/core";

/**
 * Extra providers for development builds. Empty here: `angular.json` replaces this file with
 * `dev-providers.development.ts` in the development configuration, so nothing in `src/dev` can end up in
 * a production bundle.
 */
export const devProviders: Array<Provider | EnvironmentProviders> = [];
