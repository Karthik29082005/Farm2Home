import * as orderService from "../services/orderService.js";
import * as paymentService from "../services/paymentService.js";

export async function getCart(request, response) {
  response.status(200).json({ cart: await orderService.getCustomerCart(request.user._id) });
}

export async function addCartItem(request, response) {
  const cart = await orderService.addCartItem(
    request.user._id,
    request.validatedBody.productId,
    request.validatedBody.quantityLitres,
  );
  response.status(200).json({ cart });
}

export async function setCartItem(request, response) {
  const cart = await orderService.setCartItem(
    request.user._id,
    request.params.productId,
    request.validatedBody.quantityLitres,
  );
  response.status(200).json({ cart });
}

export async function removeCartItem(request, response) {
  const cart = await orderService.removeCartItem(request.user._id, request.params.productId);
  response.status(200).json({ cart });
}

export async function clearCart(request, response) {
  await orderService.clearCustomerCart(request.user._id);
  response.status(204).end();
}

export async function checkout(request, response) {
  const orders = await orderService.checkoutCustomerCart(
    request.user._id,
    request.validatedBody,
  );
  response.status(201).json({ orders });
}

export async function listCustomerOrders(request, response) {
  response.status(200).json({
    orders: await orderService.listCustomerOrders(request.user._id),
  });
}

export async function getCustomerOrder(request, response) {
  response.status(200).json({
    order: await orderService.getCustomerOrder(request.user._id, request.params.orderId),
  });
}

export async function cancelOrder(request, response) {
  response.status(200).json({
    order: await orderService.cancelCustomerOrder(request.user._id, request.params.orderId),
  });
}

export async function createPaymentOrder(request, response) {
  response.status(201).json({ payment: await paymentService.createCustomerPaymentOrder(request.user._id, request.params.orderId) });
}

export async function verifyPayment(request, response) {
  response.status(200).json({ order: await paymentService.verifyCustomerPayment(request.user._id, request.params.orderId, request.validatedBody) });
}

export async function reportPaymentFailure(request, response) {
  response.status(200).json({ payment: await paymentService.recordCustomerPaymentFailure(request.user._id, request.params.orderId, request.validatedBody.razorpay_payment_id) });
}

export async function razorpayWebhook(request, response) {
  response.status(200).json(await paymentService.processRazorpayWebhook(
    request.body,
    request.get("x-razorpay-signature"),
    request.get("x-razorpay-event-id"),
  ));
}

export async function listFarmerOrders(request, response) {
  response.status(200).json({ orders: await orderService.listFarmerOrders(request.user._id) });
}

export async function transitionFarmerOrder(request, response) {
  response.status(200).json({
    order: await orderService.transitionFarmerOrder(
      request.user._id,
      request.params.orderId,
      request.validatedBody.status,
      request.validatedBody.note,
    ),
  });
}
