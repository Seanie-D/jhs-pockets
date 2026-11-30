import type { PluginRpcContract } from "@getpaseo/plugin";
import { useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import type { ZodType, input as ZodInput, output as ZodOutput } from "zod";

// The board reads one way: one RPC, polled. The key is the contract's name and its input, so a render test can fill
// the cache with fixtures and the view never knows the difference.
export function useHouseQuery<I extends ZodType, O extends ZodType>(contract: PluginRpcContract<I, O>, input: ZodInput<I>, refetchMs: number) {
  const call = useRpc(contract);
  return useQuery<ZodOutput<O>>({
    queryKey: [contract.name, input],
    // SDK 0.16 types the call's input as PluginWireInput<…> (binary payloads); ours is never binary.
    queryFn: () => call(input as Parameters<typeof call>[0]),
    refetchInterval: refetchMs,
    refetchIntervalInBackground: false,
  });
}
