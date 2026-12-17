import {
  getFarmerOverview,
  getOwnFarm,
  saveOwnFarm,
  updateFarmerProfile,
} from "../services/farmerService.js";
import {
  createFarmerProduct,
  deactivateFarmerProduct,
  listFarmerProducts,
  updateFarmerProduct,
} from "../services/productService.js";
import { getFarmerSales } from "../services/salesService.js";

export async function getOverview(request, response) {
  response.status(200).json(await getFarmerOverview(request.user._id));
}

export async function patchProfile(request, response) {
  const user = await updateFarmerProfile(request.user._id, request.validatedBody);
  response.status(200).json({ user });
}

export async function getFarm(request, response) {
  response.status(200).json({ farm: await getOwnFarm(request.user._id) });
}

export async function putFarm(request, response) {
  const farm = await saveOwnFarm(request.user._id, request.validatedBody);
  response.status(200).json({ farm });
}

export async function getProducts(request, response) {
  response.status(200).json({ products: await listFarmerProducts(request.user._id) });
}

export async function postProduct(request, response) {
  const product = await createFarmerProduct(request.user._id, request.validatedBody);
  response.status(201).json({ product });
}

export async function patchProduct(request, response) {
  const product = await updateFarmerProduct(
    request.user._id,
    request.params.productId,
    request.validatedBody,
  );
  response.status(200).json({ product });
}

export async function deleteProduct(request, response) {
  const product = await deactivateFarmerProduct(request.user._id, request.params.productId);
  response.status(200).json({ product });
}

export async function sales(request, response) {
  const summary = await getFarmerSales(request.user._id, request.query.period ?? "daily");
  response.status(200).json({ summary });
}
