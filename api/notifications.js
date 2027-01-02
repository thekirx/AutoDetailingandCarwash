import { handlePointsShopExpiryRequest } from '../server/pointsShop.mjs'
import { createGateway } from '../server/apiGateway.mjs'
import { handleAutomationSweepRequest } from '../server/automationSweepApi.mjs'
import { handleBusybeeRequest } from '../server/busybeeApi.mjs'
import { handleLifecycleSmsRequest } from '../server/lifecycleSmsApi.mjs'
import { handleNotifyBookingRequest } from '../server/notifyBookingApi.mjs'
import { handleNotifyOpsFormRequest } from '../server/notifyOpsFormApi.mjs'
import { handleNotifyPlannerRequest } from '../server/notifyPlannerApi.mjs'
import { handleNotifyPosRequest } from '../server/notifyPosApi.mjs'
import { handlePosAnnounceRequest } from '../server/posAnnounceApi.mjs'
import { handleNotifyOpsEventRequest } from '../server/notifyOpsEventApi.mjs'
import { handlePushSubscribeRequest, handleSendPushRequest } from '../server/pushApi.mjs'
import { handlePushDevicesRequest } from '../server/pushDevicesApi.mjs'
import { handleNotificationSettingsRequest } from '../server/notificationSettingsApi.mjs'
import { handleNotificationBroadcastRequest } from '../server/notificationBroadcastApi.mjs'
import { handleNotificationBroadcastKindsRequest } from '../server/notificationBroadcastKindsApi.mjs'
import { handleNotificationTemplatesRequest } from '../server/notificationTemplatesApi.mjs'
import { handleNotificationConfigRequest } from '../server/notificationConfigApi.mjs'
import { handleSmsTemplatesRequest } from '../server/smsTemplatesApi.mjs'
import { handleBirthdayGreetingsRequest } from '../server/birthdayGreetingsApi.mjs'
import { handleBookingRemindersRequest } from '../server/bookingRemindersApi.mjs'
import { handleMaintenanceRemindersRequest } from '../server/maintenanceRemindersApi.mjs'

export const operations = Object.freeze({
  'points-shop-expiry': handlePointsShopExpiryRequest,
  'automation-sweep': handleAutomationSweepRequest,
  busybee: handleBusybeeRequest,
  'lifecycle-sms': handleLifecycleSmsRequest,
  'maintenance-reminders': handleMaintenanceRemindersRequest,
  'notify-booking': handleNotifyBookingRequest,
  'notify-ops-form': handleNotifyOpsFormRequest,
  'notify-planner': handleNotifyPlannerRequest,
  'notify-pos': handleNotifyPosRequest,
  'pos-announce': handlePosAnnounceRequest,
  'notify-ops-event': handleNotifyOpsEventRequest,
  'push-subscribe': handlePushSubscribeRequest,
  'send-push': handleSendPushRequest,
  'push-devices': handlePushDevicesRequest,
  'notification-settings': handleNotificationSettingsRequest,
  'notification-config': handleNotificationConfigRequest,
  'notification-broadcast': handleNotificationBroadcastRequest,
  'notification-broadcast-kinds': handleNotificationBroadcastKindsRequest,
  'notification-templates': handleNotificationTemplatesRequest,
  'sms-templates': handleSmsTemplatesRequest,
  'birthday-greetings': handleBirthdayGreetingsRequest,
  'booking-reminders': handleBookingRemindersRequest,
})

export default createGateway(operations)
