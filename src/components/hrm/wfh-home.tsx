"use client";
import { useEffect, useState } from "react";
import { LocationPicker, type PickerIds } from "./location-picker";

const WFH = "Work from home";
const HOME_IDS: PickerIds = { address: "f_home_address", lat: "f_home_lat", lng: "f_home_lng" };
const HOME_FIELDS = [HOME_IDS.address, HOME_IDS.lat, HOME_IDS.lng];

/**
 * Leave form: when the leave type is "Work from home", shows the home address and pin fields with the map helpers
 * (find on map, use my current location). For other leave types those fields are hidden.
 */
export function WfhHome({ radius }: { radius: number }) {
  const [wfh, setWfh] = useState(false);

  useEffect(() => {
    const type = document.getElementById("f_leave_type") as HTMLSelectElement | null;
    const sync = () => {
      const on = type?.value === WFH;
      setWfh(on);
      for (const id of HOME_FIELDS) {
        const box = document.getElementById(id)?.parentElement;
        if (box) box.hidden = !on;
      }
    };
    sync();
    type?.addEventListener("change", sync);
    return () => type?.removeEventListener("change", sync);
  }, []);

  if (!wfh) return null;
  return (
    <LocationPicker ids={HOME_IDS} radius={radius}
      hint={`Working from home: give your home address and put the pin on your home. On these days you can check in within ${radius} m of the pin.`} />
  );
}
