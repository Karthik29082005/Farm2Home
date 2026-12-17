import {
  getPublicFarm,
  getPublicFarmer,
  getPublicProduct,
  listPublicFarmers,
  listPublicProducts,
} from "../services/catalogService.js";

export async function getProducts(request, response) {
  response.status(200).json(await listPublicProducts(request.validatedQuery));
}

export async function getProduct(request, response) {
  response.status(200).json({ product: await getPublicProduct(request.params.productId) });
}

export async function getFarmers(request, response) {
  response.status(200).json({ farmers: await listPublicFarmers(request.validatedQuery) });
}

export async function getFarmer(request, response) {
  response.status(200).json(await getPublicFarmer(request.params.farmerId));
}

export async function getFarm(request, response) {
  response.status(200).json({ farm: await getPublicFarm(request.params.farmId) });
}
