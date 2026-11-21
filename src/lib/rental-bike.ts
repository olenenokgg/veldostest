type BikeCharacteristics = {
  model: string;
  serial_number?: string | null;
  frame_number?: string | null;
  motor_number?: string | null;
  color?: string | null;
  estimated_value?: number | null;
  battery_count?: number | null;
};

// Empty values belong to the replacement bike too; never retain the old bike's data.
export function rentalBikeFields(bike: BikeCharacteristics) {
  return {
    model: bike.model,
    serial_number: bike.serial_number ?? "",
    frame_number: bike.frame_number ?? "",
    motor_number: bike.motor_number ?? "",
    color: bike.color ?? "",
    estimated_value: bike.estimated_value ?? 0,
    battery_count: bike.battery_count ?? 0,
  };
}