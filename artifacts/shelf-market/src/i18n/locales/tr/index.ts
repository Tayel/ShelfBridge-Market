// Every group of strings for this language. Each group is written by area of the site; later groups win on a clash.
import shell from "./shell";
import core from "./core";
import start from "./start";
import owner from "./owner";
import holder from "./holder";
import shop from "./shop";
import admin from "./admin";
import legal from "./legal";
import business from "./business";
import walkin from "./walkin";
import trust from "./trust";
import alerts from "./alerts";

export default { ...core, ...shell, ...start, ...owner, ...holder, ...shop, ...admin, ...legal, ...business, ...walkin, ...trust, ...alerts };
