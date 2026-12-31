// Customer perks on the POS order: birthday code, refer-a-friend reward, membership (B-008: split out of PosPage.jsx,
// no behaviour change). The page decides whether any perk applies and computes the referral targets.
import { Gift } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { BIRTHDAY_GIFT_LABEL, formatPerkDate } from '@/lib/birthdayPerk'

function ReferralPerk({ referralSettings, referralRewards, referralApplied, referralTargets, referralBlocked, onRemoveReferral, onApplyReferral }) {
  return (
    <div className="mt-1 text-xs">
      <p className="font-medium text-primary">
        <Gift className="mr-1 inline size-3.5" aria-hidden />
        Refer-a-friend reward: {referralSettings.reward_label} · use by {formatPerkDate(referralRewards[0].expires_at)}
      </p>
      {referralApplied ? (
        <p className="mt-1 text-muted-foreground">
          Applied to {referralApplied.name}.{' '}
          <button type="button" className="font-medium text-primary underline" onClick={onRemoveReferral}>
            Remove
          </button>
        </p>
      ) : referralTargets.length ? (
        <div className="mt-1 flex flex-wrap gap-1.5">
          {referralTargets.map((line) => (
            <Button key={line.key} type="button" size="sm" variant="outline" className="min-h-9" onClick={() => onApplyReferral(line.key)}>
              Use on {line.name}
            </Button>
          ))}
        </div>
      ) : (
        <p className="mt-1 text-muted-foreground">{referralBlocked}</p>
      )}
    </div>
  )
}

export default function PosCustomerPerks({ birthdayPerk, birthdayCode, setBirthdayCode, activeMembership, referralOn, ...referral }) {
  return (
    <>
      {birthdayPerk ? (
        <label className="mt-1 block text-xs font-medium text-primary">
          Birthday {BIRTHDAY_GIFT_LABEL} available
          <Input
            value={birthdayCode}
            onChange={(e) => setBirthdayCode(e.target.value.toUpperCase())}
            placeholder="Birthday code"
            autoComplete="off"
            maxLength={8}
            className="mt-1 h-9 uppercase"
            aria-label="Birthday code"
          />
        </label>
      ) : null}
      {referralOn ? <ReferralPerk {...referral} /> : null}
      {activeMembership ? (
        <p className="mt-1 text-xs font-medium text-primary">
          {activeMembership.name}
          {activeMembership.discount_percent > 0 ? ` · ${activeMembership.discount_percent}% off services` : ''}
          {(activeMembership.included_services || []).length
            ? ` · ${(activeMembership.included_services || []).length} included`
            : ''}
        </p>
      ) : null}
    </>
  )
}
