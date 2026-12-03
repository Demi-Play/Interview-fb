// DTO для сообщения об изменении линии дифы
export type JsonValue = null | string | number | boolean | { [key: string]: JsonValue } | JsonValue[];

export interface LineChangeMessage {
  type: 'new_event' | 'status_changed' | 'factor_changed' | 'event_removed';
  eventFonbetId: number;
  field?: string;
  oldValue?: JsonValue;
  newValue?: JsonValue;
  changedAt: string;
  reason?: string;
}
