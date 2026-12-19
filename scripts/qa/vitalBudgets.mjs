export function assessVitalBudgets({ lcpMs, cls, supported }) {
  return {
    passLcp: supported === true && Number.isFinite(lcpMs) && lcpMs > 0 && lcpMs <= 2500,
    passCls: supported === true && Number.isFinite(cls) && cls >= 0 && cls <= 0.1,
  }
}
