"use client";
import { LocationPicker, type PickerIds } from "./location-picker";

const HOME_IDS: PickerIds = { address: "f_home_address", lat: "f_home_lat", lng: "f_home_lng" };

/** Work from home form: the map helpers (find on map, use my current location) that fill in the home address and pin. */
export function WfhHome({ radius }: { radius: number }) {
  return (
    <LocationPicker ids={HOME_IDS} radius={radius}
      hint={`Give your home address and put the pin on your home. On these days you can check in within ${radius} m of the pin.`} />
  );
}
