import * as deliveryService from "../services/deliveryService.js";

export async function listMine(request, response) {
  response.status(200).json({ deliveries: await deliveryService.listPartnerDeliveries(request.user._id) });
}

export async function transitionMine(request, response) {
  const delivery = await deliveryService.transitionPartnerDelivery(
    request.user._id,
    request.params.deliveryId,
    request.validatedBody.status,
  );
  response.status(200).json({ delivery });
}

export async function updateLocation(request, response) {
  response.status(201).json({
    location: await deliveryService.recordPartnerLocation(
      request.user._id,
      request.params.deliveryId,
      request.validatedBody,
    ),
  });
}

export async function customerTracking(request, response) {
  response.status(200).json({
    delivery: await deliveryService.getCustomerDeliveryTracking(request.user._id, request.params.orderId),
  });
}

export async function adminAssignments(_request, response) {
  response.status(200).json(await deliveryService.listAdminDeliveryAssignments());
}

export async function adminAssign(request, response) {
  const delivery = await deliveryService.assignDelivery(
    request.validatedBody.orderId,
    request.validatedBody.partnerId,
  );
  response.status(201).json({ delivery });
}
