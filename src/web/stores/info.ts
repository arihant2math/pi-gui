// Facts about this installation (`global.info`): asked once per connection, since they don't change while the server
// runs. The page uses the home folder to write paths the short way.

import { useEffect, useState } from "react";
import type { Methods } from "../../protocol/methods.ts";
import { type Server, useServer } from "../transport/server.ts";

/** What `global.info` answers. */
export type Info = Methods["global.info"]["result"];

const asked = new WeakMap<Server, Promise<Info>>();

/** The installation's facts as `server` answers them: asked once, and again after a call that failed. */
export function askInfo(server: Server): Promise<Info> {
	let answer = asked.get(server);
	if (answer === undefined) {
		answer = server.call("global.info", null);
		asked.set(server, answer);
		answer.catch(() => asked.delete(server));
	}
	return answer;
}

/** The installation's facts; `undefined` until they are in (and for good if the call fails: paths then show whole). */
export function useInfo(): Info | undefined {
	const server = useServer();
	const [info, setInfo] = useState<Info>();
	useEffect(() => {
		let gone = false;
		askInfo(server).then(
			(value) => (gone ? undefined : setInfo(value)),
			() => {},
		);
		return () => {
			gone = true;
		};
	}, [server]);
	return info;
}

/** `path` as people write it: the home folder as `~`. */
export function shortPath(path: string, home: string | undefined): string {
	if (home === undefined || home === "" || home === "/") return path;
	if (path === home) return "~";
	return path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path;
}

/** `typed` as a full path: a leading `~` is the home folder. */
export function fullPath(typed: string, home: string | undefined): string {
	if (home === undefined) return typed;
	if (typed === "~") return home;
	return typed.startsWith("~/") ? `${home}${typed.slice(1)}` : typed;
}
