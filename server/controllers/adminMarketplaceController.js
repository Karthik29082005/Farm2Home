import {
  listFarmers,
  listProducts,
  reviewFarmer,
  setProductAvailability,
} from "../services/adminMarketplaceService.js";

export async function getFarmers(_request, response) {
  response.status(200).json({ farmers: await listFarmers() });
}

export async function approveFarmer(request, response) {
  const farm = await reviewFarmer(
    request.params.farmerId,
    request.user._id,
    "approved",
    request.validatedBody.reviewNote,
  );
  response.status(200).json({ farm });
}

export async function rejectFarmer(request, response) {
  const farm = await reviewFarmer(
    request.params.farmerId,
    request.user._id,
    "rejected",
    request.validatedBody.reviewNote,
  );
  response.status(200).json({ farm });
}

export async function getProducts(_request, response) {
  response.status(200).json({ products: await listProducts() });
}

export async function patchProductStatus(request, response) {
  const product = await setProductAvailability(
    request.params.productId,
    request.validatedBody.isAvailable,
  );
  response.status(200).json({ product });
}
