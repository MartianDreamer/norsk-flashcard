import { BaseRouteReuseStrategy, type ActivatedRouteSnapshot, type DetachedRouteHandle, type Route } from '@angular/router';

export class TabRouteReuse extends BaseRouteReuseStrategy {
  private readonly tabs = new Map<Route, DetachedRouteHandle>();

  override shouldDetach(route: ActivatedRouteSnapshot): boolean {
    return route.routeConfig?.data?.['keepTabOpen'] === true;
  }

  override store(route: ActivatedRouteSnapshot, handle: DetachedRouteHandle | null): void {
    const config = route.routeConfig;
    if (!config) return;
    if (handle) this.tabs.set(config, handle);
    else this.tabs.delete(config);
  }

  override shouldAttach(route: ActivatedRouteSnapshot): boolean {
    return this.retrieve(route) !== null;
  }

  override retrieve(route: ActivatedRouteSnapshot): DetachedRouteHandle | null {
    return route.routeConfig ? this.tabs.get(route.routeConfig) ?? null : null;
  }
}
