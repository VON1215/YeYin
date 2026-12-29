/** Same-named ArkData cloud stores must never overlap. An owner retains
 * the lease when closing failed, until a same-owner explicit recovery. */
export class HuaweiCloudStageLease {
  private static owner: string = '';
  static acquire(owner: string, recovering: boolean = false): boolean {
    if (HuaweiCloudStageLease.owner) {
      return recovering && HuaweiCloudStageLease.owner === owner;
    }
    HuaweiCloudStageLease.owner = owner;
    return true;
  }
  static release(owner: string): void {
    if (HuaweiCloudStageLease.owner === owner) { HuaweiCloudStageLease.owner = ''; }
  }
}
