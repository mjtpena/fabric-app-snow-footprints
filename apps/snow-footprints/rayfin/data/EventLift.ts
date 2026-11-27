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
export class EventLift {
  @uuid() id!: string;
  @uuid({ optional: true }) shopId?: string;
  @date() day!: Date;
  @decimal() liftPct!: number;
  @text({ min: 20, max: 200 }) reason!: string;
  @text({ min: 1, max: 255 }) createdBy!: string;
}
