import { Order } from "../models/index.js";
import { HttpError } from "../utils/httpError.js";

function getPeriodStart(period, now) {
  const start = new Date(now);
  if (period === "daily") {
    start.setUTCHours(0, 0, 0, 0);
    return start;
  }
  if (period === "weekly") {
    start.setUTCDate(start.getUTCDate() - 6);
    start.setUTCHours(0, 0, 0, 0);
    return start;
  }
  if (period === "monthly") {
    start.setUTCDate(1);
    start.setUTCHours(0, 0, 0, 0);
    return start;
  }
  throw new HttpError(400, "Period must be daily, weekly, or monthly");
}

export async function getFarmerSales(farmerId, period) {
  const now = new Date();
  const startDate = getPeriodStart(period, now);
  const rows = await Order.aggregate([
    { $match: { farmer: farmerId, createdAt: { $gte: startDate, $lte: now } } },
    {
      $group: {
        _id: "$status",
        count: { $sum: 1 },
        deliveredCount: {
          $sum: { $cond: [{ $eq: ["$status", "Delivered"] }, 1, 0] },
        },
        deliveredSalesPaise: {
          $sum: {
            $cond: [{ $eq: ["$status", "Delivered"] }, "$totalPaise", 0],
          },
        },
      },
    },
  ]);
  const ordersByStatus = Object.fromEntries(rows.map((row) => [row._id, row.count]));
  return {
    period,
    startDate,
    endDate: now,
    totalOrders: rows.reduce((total, row) => total + row.count, 0),
    completedOrders: rows.reduce((total, row) => total + row.deliveredCount, 0),
    salesPaise: rows.reduce((total, row) => total + row.deliveredSalesPaise, 0),
    ordersByStatus,
  };
}
