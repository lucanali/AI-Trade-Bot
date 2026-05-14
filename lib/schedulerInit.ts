import { startMonitoringScheduler } from "../services/scheduler";

let schedulerInitialised = false;

export function initScheduler(): void {
  if (schedulerInitialised) {
    return;
  }

  schedulerInitialised = true;
  void startMonitoringScheduler();
}
