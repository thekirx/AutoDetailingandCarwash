import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { canonicalPhMobile, normalizePlate, plateValidationError } from '../src/lib/customerAuth.js'
import { validateOnboardingField } from '../src/lib/customerOnboarding.js'
import { validateQueueTicketIdentity } from '../src/lib/queueCustomerName.js'
import { validateCancellationReason, validateCrewUsername } from '../src/queue/queueLogic.js'
import { validateProvisionStaffInput } from '../src/lib/opsValidation.js'
import { promoCodeShapeError, promoVoucherWindowError } from '../src/lib/promoVoucher.js'
import { birthdayCodeShapeError, birthdayLockError } from '../src/lib/birthdayPerk.js'
import { validateCustomerNote } from '../src/lib/customerNotes.js'
import { validatePublicFormGuard } from '../src/lib/publicFormGuard.js'
import { isValidPaymentRef, POS_MAX_LINE_QUANTITY, POS_PAYMENT_REF_MIN } from '../src/lib/posSale.js'
import { cashAdvanceReleaseError } from '../src/lib/cashAdvanceCode.js'

/**
 * Executable form of docs/plans/2026-12-22-full-system-test-plan/14-INPUT-AND-ERROR-VALIDATION-MATRIX.md,
 * logic layer. Each case id is the plan's row id, so a failure points straight at the plan.
 * Expected values are literals from the plan (the owner-facing wording), never recomputed from the code.
 *
 * This covers ONLY the pure validation layer. The same rows must also be proved at the API and
 * database layers (plan section 14.3); a rule enforced here alone is a PARTIAL.
 */

describe('V-A identity: phone', () => {
  it('V-A01 accepts every typed form of the owner test number and reduces them to one', () => {
    for (const typed of ['09625294043', '+639625294043', '639625294043', '9625294043', '+63 962 529 4043', '0962-529-4043']) {
      assert.equal(validateOnboardingField('phone', typed), '', typed)
      assert.equal(canonicalPhMobile(typed), '09625294043', typed) // V-A02: one customer, not three
    }
  })
  it('V-A01 refuses empty and too-short phones with the plain message', () => {
    assert.equal(validateOnboardingField('phone', ''), 'Enter your mobile number.')
    assert.equal(validateOnboardingField('phone', 'abc'), 'Enter your mobile number.')
    assert.equal(validateOnboardingField('phone', '962529404'), 'Use a PH mobile like 09XXXXXXXXX.')
    assert.equal(validateOnboardingField('phone', '1'.repeat(14)), 'Use a PH mobile like 09XXXXXXXXX.')
  })
  it('V-A03 Team Lead ticket phone is optional but must be 10+ digits when given', () => {
    const base = { vehicle_plate: 'DB4135', service_id: 'svc' }
    assert.equal(validateQueueTicketIdentity({ ...base }), null)
    assert.equal(validateQueueTicketIdentity({ ...base, customer_phone: '09625294043' }), null)
    assert.equal(validateQueueTicketIdentity({ ...base, customer_phone: '0962' }), 'Phone number must be at least 10 digits.')
  })
  // D-004 (fixed 25 Dec): the check used to be length-only, so a non-PH number passed although the message
  // promises "a PH mobile". Now the number must reduce to 09 + 9 digits, as sign-in does.
  it('V-A01 refuses a number that is not a PH mobile (09xxxxxxxxx)', () => {
    for (const bad of ['1234567890', '+14155550123', '0812345678', '08123456789', '639', '+63 812 345 6789']) {
      assert.equal(validateOnboardingField('phone', bad), 'Use a PH mobile like 09XXXXXXXXX.', bad)
    }
  })
})

describe('V-A identity: plate (DB4135 is the owner test car)', () => {
  it('V-A04/A05 accepts DB4135 however it is typed and normalises to one value', () => {
    for (const typed of ['DB4135', 'DB 4135', 'db-4135', 'db 4135', 'DB4135\n', ' DB4135 ']) {
      assert.equal(plateValidationError(typed), null, JSON.stringify(typed))
      assert.equal(normalizePlate(typed), 'DB4135', JSON.stringify(typed))
    }
  })
  it('V-A04 refuses the documented bad plates with the documented message', () => {
    assert.equal(plateValidationError(''), 'Plate, conduction sticker, or temporary / TOP number is required.')
    assert.equal(plateValidationError('   '), 'Plate, conduction sticker, or temporary / TOP number is required.')
    assert.equal(plateValidationError('1234'), 'Too short. Use the LTO plate, conduction sticker (5–8 digits), or temporary / TOP.')
    assert.equal(plateValidationError('AB'), 'Too short. Use the LTO plate, conduction sticker (5–8 digits), or temporary / TOP.')
    assert.equal(plateValidationError('ABCDEFGHIJK1'), 'Too long. Check the plate or sticker.')
    assert.equal(plateValidationError('ABCDE'), 'Add the numbers. Letter-only values are not a plate.')
    assert.equal(plateValidationError('09625294043'), 'That looks like a phone number. Enter the vehicle plate or sticker instead.')
  })
  it('V-A06 accepts conduction stickers and V-U05 never lets markup through as a plate', () => {
    assert.equal(plateValidationError('CS12345'), null)
    assert.equal(plateValidationError('12345678'), null)
    // Long markup is refused; short markup is reduced to letters+digits (e.g. "' OR 1=1 --" becomes the
    // harmless plate OR11). Either way nothing but A-Z0-9 can ever be stored as the plate.
    for (const bad of ['<script>alert(1)</script>', '"><img src=x onerror=alert(1)>']) {
      assert.notEqual(plateValidationError(bad), null, bad)
    }
    for (const bad of ['<script>alert(1)</script>', '"><img src=x onerror=alert(1)>', "' OR 1=1 --", '<b>1</b>2']) {
      assert.match(normalizePlate(bad), /^[A-Z0-9]*$/, 'normalised plate must be alphanumeric only')
    }
  })
})

describe('V-A identity: name, birthday, email, password, terms', () => {
  it('V-A08 name', () => {
    assert.equal(validateOnboardingField('full_name', 'Joax Cuady'), '')
    assert.equal(validateOnboardingField('full_name', 'J'), 'Enter your full name.')
    assert.equal(validateOnboardingField('full_name', '1234'), 'Name needs letters.')
  })
  it('V-A10 birthday', () => {
    assert.equal(validateOnboardingField('date_of_birth', '1990-05-14'), '')
    assert.equal(validateOnboardingField('date_of_birth', ''), 'Pick your birthday.')
    assert.equal(validateOnboardingField('date_of_birth', '2999-01-01'), 'Birthday cannot be in the future.')
    assert.equal(validateOnboardingField('date_of_birth', '1900-01-01'), 'Check the birthday year.')
  })
  it('V-A11 a saved birthday is locked: change and clear refused, same value and first save allowed', () => {
    assert.equal(birthdayLockError('1990-05-14', '1991-01-01'), 'Birthday is locked after the first save.')
    assert.equal(birthdayLockError('1990-05-14', ''), 'Birthday is locked after the first save.')
    assert.equal(birthdayLockError('1990-05-14', '1990-05-14'), null)
    assert.equal(birthdayLockError('', '1990-05-14'), null)
  })
  it('V-A12 email is optional, shape-checked', () => {
    assert.equal(validateOnboardingField('email', ''), '')
    assert.equal(validateOnboardingField('email', 'joax@example.com'), '')
    assert.equal(validateOnboardingField('email', 'abc'), 'That email does not look right.')
    assert.equal(validateOnboardingField('email', 'a b@c.com'), 'That email does not look right.')
  })
  it('V-A13/A14 password, confirmation and terms', () => {
    assert.equal(validateOnboardingField('password', '12345678'), '')
    assert.equal(validateOnboardingField('password', '1234567'), 'Use at least 8 characters.')
    assert.equal(validateOnboardingField('confirm', '', { password: 'x' }), 'Confirm your password.')
    assert.equal(validateOnboardingField('confirm', 'x', { password: 'y' }), 'Passwords do not match.')
    assert.equal(validateOnboardingField('accepted_terms', false), 'Accept the Terms and Privacy Policy to continue.')
    assert.equal(validateOnboardingField('accepted_terms', true), '')
  })
})

describe('V-B staff accounts', () => {
  const ok = { email: 'a@b.co', full_name: 'A', role: 'staff', branch_slug: 'bacoor' }
  it('V-B01..B05 required fields and role/branch rules', () => {
    assert.throws(() => validateProvisionStaffInput({ ...ok, email: 'bad' }), /Valid email is required\./)
    assert.throws(() => validateProvisionStaffInput({ ...ok, full_name: '' }), /Full name is required\./)
    assert.throws(() => validateProvisionStaffInput({ ...ok, role: 'BossMich' }), /Role "BossMich" is not allowed\./)
    assert.throws(() => validateProvisionStaffInput({ ...ok, branch_slug: undefined }), /Branch is required for this role\./)
    assert.throws(() => validateProvisionStaffInput({ ...ok, phone: '0962' }), /Phone must have at least 10 digits\./)
  })
  it('V-B01 trims and lower-cases the email', () => {
    assert.deepEqual(validateProvisionStaffInput({ ...ok, email: ' A@B.CO ', full_name: ' A ' }),
      { email: 'a@b.co', full_name: 'A', role: 'staff', branch_slug: 'bacoor', phone: null })
  })
  it('V-B06 crew username', () => {
    assert.equal(validateCrewUsername('Ab_C.d-1'), 'ab_c.d-1')
    assert.throws(() => validateCrewUsername('ab'), /Username is required \(min 3 characters\)\./)
    assert.throws(() => validateCrewUsername('a b'), /Username may only use letters, numbers, dots, underscores, or hyphens\./)
    assert.throws(() => validateCrewUsername('ÄBC'), /Username may only use letters, numbers, dots, underscores, or hyphens\./)
  })
})

describe('V-C ticket', () => {
  it('V-C01 at least one service', () => {
    assert.equal(validateQueueTicketIdentity({ vehicle_plate: 'DB4135' }), 'Select at least one service, package, or detailing service.')
    assert.equal(validateQueueTicketIdentity({ vehicle_plate: 'DB4135', service_ids: ['a'] }), null)
  })
  it('V-C03 cancel reason is 3 to 500 characters, trimmed', () => {
    assert.equal(validateCancellationReason('').error, 'Cancel reason must be at least 3 characters.')
    assert.equal(validateCancellationReason('ab').error, 'Cancel reason must be at least 3 characters.')
    assert.deepEqual(validateCancellationReason('  abc  '), { ok: true, reason: 'abc' })
    assert.equal(validateCancellationReason('x'.repeat(500)).ok, true)
    assert.equal(validateCancellationReason('x'.repeat(501)).error, 'Cancel reason must be 500 characters or fewer.')
  })
})

describe('V-D POS and money', () => {
  it('V-D01 GCash/card need a reference of 4+ characters; cash does not', () => {
    assert.equal(POS_PAYMENT_REF_MIN, 4)
    assert.equal(isValidPaymentRef('cash', ''), true)
    assert.equal(isValidPaymentRef('gcash', '123'), false)
    assert.equal(isValidPaymentRef('gcash', '1234'), true)
    assert.equal(isValidPaymentRef('card', ''), false)
  })
  it('V-D02 line quantity ceiling is 99', () => assert.equal(POS_MAX_LINE_QUANTITY, 99))
  it('V-D08 birthday code is BD plus four of A-Z 2-9', () => {
    assert.equal(birthdayCodeShapeError('BD2345'), null)
    assert.equal(birthdayCodeShapeError('bd2345'), null)
    for (const bad of ['BD0123', 'XX2345', '', 'BD234']) {
      assert.equal(birthdayCodeShapeError(bad), 'Type the birthday code before the service is free.', bad)
    }
  })
  it('V-D09 voucher code shape and every window state has its own message', () => {
    assert.equal(promoCodeShapeError('abc'), 'Type a voucher code of 4 to 16 letters or numbers.')
    assert.equal(promoCodeShapeError('abcd'), null)
    const today = '2026-12-22'
    assert.equal(promoVoucherWindowError({ is_active: false }, today), 'That voucher is not active.')
    assert.equal(promoVoucherWindowError({ is_active: true, starts_on: '2027-01-01', max_uses: 5, uses_count: 0 }, today), 'That voucher is not open yet.')
    assert.equal(promoVoucherWindowError({ is_active: true, ends_on: '2026-12-01', max_uses: 5, uses_count: 0 }, today), 'That voucher has expired.')
    assert.equal(promoVoucherWindowError({ is_active: true, max_uses: 5, uses_count: 5 }, today), 'That voucher has no uses left.')
    assert.equal(promoVoucherWindowError({ is_active: true, max_uses: 5, uses_count: 4 }, today), null)
  })
  it('V-D09 a 16-character voucher ends exactly at the limit (boundary)', () => {
    assert.equal(promoCodeShapeError('A'.repeat(16)), null)
    assert.equal(promoCodeShapeError('A'.repeat(3)), 'Type a voucher code of 4 to 16 letters or numbers.')
  })
})

describe('V-E cash advance approval code', () => {
  const approved = [{ status: 'resolved', payload: { approval_code: 'CA2345', branch: 'bacoor', amount: 500 } }]
  const line = { kind: 'ca_release', amount_minor: 50000, reason: 'ca2345' }
  it('V-E01 matching code, branch and amount is accepted', () => {
    assert.equal(cashAdvanceReleaseError(line, approved, { branch: 'bacoor', lines: [line] }), null)
  })
  it('V-E01 empty code, other branch, other amount and reuse are each refused with the documented message', () => {
    assert.equal(cashAdvanceReleaseError({ ...line, reason: '' }, approved, { branch: 'bacoor' }), 'Type the approval code before cash leaves the drawer.')
    const noMatch = 'That approval code does not match an approved cash advance for this branch and amount.'
    assert.equal(cashAdvanceReleaseError(line, approved, { branch: 'cavite', lines: [line] }), noMatch)
    assert.equal(cashAdvanceReleaseError({ ...line, amount_minor: 40000 }, approved, { branch: 'bacoor' }), noMatch)
    const twin = { ...line }
    assert.equal(cashAdvanceReleaseError(line, approved, { branch: 'bacoor', lines: [line, twin] }), 'That approval code is already on this sheet.')
  })
})

describe('V-F notes and public form guard', () => {
  it('V-F01 note is required, at most 4000 characters, type general or complaint', () => {
    assert.equal(validateCustomerNote({ body: '' }).errors.body, 'Note is required')
    assert.equal(validateCustomerNote({ body: 'x'.repeat(4001) }).errors.body, 'Note is too long')
    assert.equal(validateCustomerNote({ body: 'x'.repeat(4000) }).ok, true)
    assert.equal(validateCustomerNote({ body: 'ok', noteType: 'weird' }).errors.note_type, 'Invalid note type')
  })
  it('V-F04 a filled honeypot or an instant submit is refused', () => {
    assert.equal(validatePublicFormGuard({ openedAt: Date.now() - 5000, honeypot: 'x' }), 'Unable to submit right now.')
    assert.equal(validatePublicFormGuard({ openedAt: Date.now(), honeypot: '' }), 'Please wait a moment and try again.')
    assert.equal(validatePublicFormGuard({}), 'Please wait a moment and try again.')
    assert.equal(validatePublicFormGuard({ openedAt: Date.now() - 5000, honeypot: '' }), null)
  })
})
