// Aseel pricing rules — the only place where the service fee is calculated.
// BR-01: buyer price = maker price + round(maker price × fee rate). The fee is added ON TOP and is never
//        deducted from the maker's price: the maker always receives the full price they set.
// BR-02: the fee rate comes from the maker's type, never from a form field.
const FEE_RATES = Object.freeze({
  artisan: 0.15,
  productive_family: 0.15,
  person_of_determination: 0.10,
});

function feeRateFor(makerType) {
  if (!Object.prototype.hasOwnProperty.call(FEE_RATES, makerType)) {
    throw new Error('Unknown maker type: ' + makerType);
  }
  return FEE_RATES[makerType];
}

// Rounded to the nearest pound (UC-20).
function serviceFee(makerPrice, rate) {
  return Math.round(Number(makerPrice) * rate);
}

function priceBreakdown(makerPrice, makerType) {
  const rate = feeRateFor(makerType);
  const fee = serviceFee(makerPrice, rate);
  const maker = Number(makerPrice);
  return {
    maker_price: maker,
    service_fee_rate: rate,
    service_fee_percent: Math.round(rate * 100),
    service_fee_amount: fee,
    buyer_price: maker + fee,
  };
}

// One order line from its snapshot (BR-03, BR-22): the unit maker price and fee rate copied at checkout.
function orderLine(unitMakerPrice, rate, quantity) {
  const unitFee = serviceFee(unitMakerPrice, rate);
  const unitBuyer = Number(unitMakerPrice) + unitFee;
  return {
    unit_service_fee: unitFee,
    unit_buyer_price: unitBuyer,
    line_maker_total: Number(unitMakerPrice) * quantity,
    line_service_fee: unitFee * quantity,
    line_buyer_total: unitBuyer * quantity,
  };
}

// AI pricing assistant (UC-21): total cost = materials + hours × hourly rate + packaging; fair price = cost ÷ (1 − margin), rounded.
function suggestFairPrice({ materials, hours, hourRate, packaging, margin }) {
  const cost = Number(materials || 0) + Number(hours || 0) * Number(hourRate || 0) + Number(packaging || 0);
  const m = Number(margin);
  if (!(cost > 0) || !(m >= 0) || m >= 1) return null;
  return { cost: Math.round(cost * 100) / 100, fair_price: Math.round(cost / (1 - m)) };
}

module.exports = { FEE_RATES, feeRateFor, serviceFee, priceBreakdown, orderLine, suggestFairPrice };
