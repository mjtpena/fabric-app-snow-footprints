import { date, decimal, entity, role, text, uuid } from '@microsoft/rayfin-core';

@entity()
@role('authenticated', 'read')
@role('authenticated', 'create', {
  policy: (claims, item) => claims.sub.eq(item.createdBy),
})
@role('authenticated', 'update', {
  policy: (claims, item) => claims.sub.eq(item.createdBy),
  exclude: ['createdBy'],
})
@role('authenticated', 'delete', {
  policy: (claims, item) => claims.sub.eq(item.createdBy),
})
export class StaffingCall {
  @uuid() id!: string;
  @uuid() shopId!: string;
  @date() day!: Date;
  @decimal() extraStaffHours!: number;
  @decimal() modelLiftPct!: number;
  @text({ max: 300, optional: true }) reason?: string;
  @text({ min: 1, max: 255 }) createdBy!: string;
}
