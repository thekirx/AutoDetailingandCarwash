import { createGateway } from '../server/apiGateway.mjs'
import { handleCustomerAuthLookupRequest } from '../server/customerAuthLookup.mjs'
import { handleCustomerHistoryRequest } from '../server/customerHistoryApi.mjs'
import { handleCustomerPortalRequest } from '../server/customerPortal.mjs'
import { handleCustomerSignupRequest } from '../server/customerSignup.mjs'
import { handleVehicleTransferRequest } from '../server/vehicleTransferApi.mjs'
import { bearer, readJsonBody, setCors } from '../server/httpUtil.mjs'
import { handlePublicInquiryRequest } from '../server/publicInquiry.mjs'
import { handleProvisionRequest } from '../server/provisionCustomer.mjs'
import { handleManageCustomerRequest } from '../server/customerAdminApi.mjs'
import { handleReferralRequest } from '../server/referral.mjs'
import { handleIpLocationRequest } from '../server/ipLocationApi.mjs'

export const operations = Object.freeze({
  'customer-auth-lookup': (req, res) => {
    setCors(res, 'POST, OPTIONS', req)
    return handleCustomerAuthLookupRequest(req, res, {
      getBody: () => readJsonBody(req),
      siteOrigin: req.headers.origin || `https://${req.headers.host}`,
    })
  },
  'customer-history': handleCustomerHistoryRequest,
  'customer-portal': (req, res) =>
    handleCustomerPortalRequest(req, res, {
      getAccessToken: () => bearer(req),
    }),
  'vehicle-transfer': handleVehicleTransferRequest,
  'customer-signup': (req, res) => {
    setCors(res, 'POST, OPTIONS', req)
    return handleCustomerSignupRequest(req, res, {
      getBody: () => readJsonBody(req),
    })
  },
  'public-inquiry': handlePublicInquiryRequest,
  referral: handleReferralRequest,
  'ip-location': handleIpLocationRequest,
  'provision-customer': (req, res) => {
    setCors(res, 'POST, OPTIONS', req)
    const proto = req.headers['x-forwarded-proto'] || 'https'
    const host = req.headers['x-forwarded-host'] || req.headers.host
    return handleProvisionRequest(req, res, {
      siteOrigin: `${proto}://${host}`,
      getBody: () => readJsonBody(req),
      getAccessToken: () => {
        const header = req.headers.authorization || ''
        return header.startsWith('Bearer ') ? header.slice(7) : null
      },
    })
  },
  'manage-customer': (req, res) =>
    handleManageCustomerRequest(req, res, {
      getBody: () => readJsonBody(req),
      getAccessToken: () => bearer(req),
    }),
})

export default createGateway(operations)
