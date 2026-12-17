import {
  createFarmerBatch,
  getOrderTraceability,
  listAdminBatches,
  listAdminQualityReports,
  listFarmerBatches,
  reviewQualityReport,
  submitQualityReport,
  updateFarmerBatch,
} from "../services/batchService.js";

export async function listMine(request, response) {
  response.status(200).json({ batches: await listFarmerBatches(request.user._id) });
}

export async function createMine(request, response) {
  const batch = await createFarmerBatch(request.user._id, request.validatedBody);
  response.status(201).json({ batch });
}

export async function updateMine(request, response) {
  const batch = await updateFarmerBatch(
    request.user._id,
    request.params.batchId,
    request.validatedBody,
  );
  response.status(200).json({ batch });
}

export async function submitReport(request, response) {
  const report = await submitQualityReport(
    request.user._id,
    request.params.batchId,
    request.validatedBody,
  );
  response.status(201).json({ report });
}

export async function getAdminBatches(_request, response) {
  response.status(200).json({ batches: await listAdminBatches() });
}

export async function getAdminReports(_request, response) {
  response.status(200).json({ reports: await listAdminQualityReports() });
}

export async function verifyReport(request, response) {
  const report = await reviewQualityReport(
    request.params.reportId,
    request.user._id,
    "verified",
    request.validatedBody.reviewNote,
  );
  response.status(200).json({ report });
}

export async function rejectReport(request, response) {
  const report = await reviewQualityReport(
    request.params.reportId,
    request.user._id,
    "rejected",
    request.validatedBody.reviewNote,
  );
  response.status(200).json({ report });
}

export async function traceOrder(request, response) {
  response.status(200).json(
    await getOrderTraceability(request.params.orderId, request.user),
  );
}
