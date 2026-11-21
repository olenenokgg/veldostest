/// <reference types="bun" />
import { expect, it } from "bun:test";
import { rentalBikeFields } from "./rental-bike";

it("uses the replacement bike's frame, motor and other characteristics", () => {
  expect(rentalBikeFields({ model: "H10", serial_number: "022", frame_number: "FRAME-22", motor_number: "MOTOR-22", color: "Красный", estimated_value: 65000, battery_count: 1 })).toEqual({
    model: "H10", serial_number: "022", frame_number: "FRAME-22", motor_number: "MOTOR-22", color: "Красный", estimated_value: 65000, battery_count: 1,
  });
});

it("clears missing replacement characteristics instead of keeping the old bike's values", () => {
  expect(rentalBikeFields({ model: "H8", frame_number: null, motor_number: null, color: null, estimated_value: 0, battery_count: 0 })).toEqual({
    model: "H8", serial_number: "", frame_number: "", motor_number: "", color: "", estimated_value: 0, battery_count: 0,
  });
});