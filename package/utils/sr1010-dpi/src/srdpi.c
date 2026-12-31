// SPDX-License-Identifier: GPL-3.0-or-later
// Aggregate short LAN samples in RAM. No forwarding hooks or packet logs.
#include <arpa/inet.h>
#include <ndpi_api.h>
#include <pcap/pcap.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <sys/stat.h>
#include <time.h>
#include <unistd.h>

#ifndef DIR
#define DIR "/var/run/srdpi/"
#endif
#define MAX_FLOWS 128
#define MAX_PACKETS 384
#define MAX_APPS 64
#define WINDOW_MS 1000
#define PERIOD_MS 10000

struct endpoint { uint8_t addr[16], port[2]; };
struct tuple { struct endpoint a, b; uint8_t version, transport; };
struct flow {
	struct tuple key;
	struct ndpi_flow_struct *state;
	ndpi_protocol protocol;
	unsigned int packets, bytes;
};
struct app {
	uint16_t id;
	ndpi_protocol_category_t category;
	unsigned long long flows, bytes;
};

static struct ndpi_detection_module_struct *dpi;
static struct flow flows[MAX_FLOWS];
static struct app apps[MAX_APPS + 1];
static unsigned int used, app_count;
static unsigned long long packets, sampled, flow_count;
static volatile sig_atomic_t stopping;

static unsigned long long now_ms(void)
{
	struct timespec t;
	clock_gettime(CLOCK_MONOTONIC, &t);
	return (unsigned long long)t.tv_sec * 1000 + t.tv_nsec / 1000000;
}

static void finish(int sig)
{
	(void)sig;
	stopping = 1;
}

static unsigned int be16(const uint8_t *p)
{
	return ((unsigned int)p[0] << 8) | p[1];
}

// Only intact, unfragmented IPv4 or plain IPv6, over Ethernet.
static int parse(struct tuple *k, const uint8_t *p, unsigned int n)
{
	unsigned int h, len;
	if (n < 20) return 0;
	k->version = p[0] >> 4;
	if (k->version == 4) {
		len = be16(p + 2);
		h = (p[0] & 15) * 4;
		if (h < 20 || (be16(p + 6) & 0x3fff)) return 0;
		k->transport = p[9];
		memcpy(k->a.addr, p + 12, 4);
		memcpy(k->b.addr, p + 16, 4);
	} else if (k->version == 6 && n >= 40) {
		len = 40 + be16(p + 4);
		h = 40;
		k->transport = p[6];
		memcpy(k->a.addr, p + 8, 16);
		memcpy(k->b.addr, p + 24, 16);
	} else return 0;
	if (len > n || len < h + 8) return 0;
	if (k->transport == IPPROTO_TCP) {
		if (len < h + 20 || (p[h+12] >> 4) < 5 ||
		    h + (p[h+12] >> 4) * 4 > len) return 0;
	} else if (k->transport == IPPROTO_UDP) {
		if (be16(p+h+4) != len-h) return 0;
	} else return 0;
	memcpy(k->a.port, p+h, 2);
	memcpy(k->b.port, p+h+2, 2);
	if (memcmp(&k->a, &k->b, sizeof(k->a)) > 0) {
		struct endpoint temp = k->a;
		k->a = k->b;
		k->b = temp;
	}
	return len;
}

static void observe(u_char *arg, const struct pcap_pkthdr *hdr, const u_char *frame)
{
	struct tuple key = {0};
	struct flow *f;
	unsigned int i;
	int len;
	(void)arg;
	packets++;
	if (hdr->caplen < 14 || hdr->caplen > 1600 || hdr->caplen != hdr->len) return;
	if (be16(frame + 12) != 0x800 && be16(frame + 12) != 0x86dd) return;
	len = parse(&key, frame + 14, hdr->caplen - 14);
	if (!len) return;
	for (i = 0; i < used; i++)
		if (!memcmp(&key, &flows[i].key, sizeof(key))) break;
	if (i == MAX_FLOWS) return;
	f = &flows[i];
	if (i == used) {
		f->state = ndpi_flow_malloc(SIZEOF_FLOW_STRUCT);
		if (!f->state) return;
		memset(f->state, 0, SIZEOF_FLOW_STRUCT);
		f->key = key;
		used++;
	}
	if (f->packets < 12)
		f->protocol = ndpi_detection_process_packet(dpi, f->state,
			frame + 14, len, now_ms(), NULL);
	f->packets++;
	f->bytes += len;
	sampled++;
}

static void aggregate(void)
{
	for (unsigned int i = 0; i < used; i++) {
		struct flow *f = &flows[i];
		uint16_t id = ndpi_get_upper_proto(f->protocol.proto);
		unsigned int j;
		for (j = 0; j < app_count; j++)
			if (apps[j].id == id && apps[j].category == f->protocol.category) break;
		if (j == app_count && j < MAX_APPS) {
			apps[j].id = id;
			apps[j].category = f->protocol.category;
			app_count++;
		}
		apps[j].flows++;
		apps[j].bytes += f->bytes;
		ndpi_free_flow(f->state);
	}
	flow_count += used;
	memset(flows, 0, sizeof(flows));
	used = 0;
}

static void quoted(FILE *out, const char *s)
{
	fputc('"', out);
	if (!s) s = "Unknown";
	for (; *s; s++) {
		if (*s == '"' || *s == '\\') fputc('\\', out);
		if ((unsigned char)*s >= 32) fputc(*s, out);
	}
	fputc('"', out);
}

static int publish(const char *error)
{
	FILE *out = fopen(DIR "worker.tmp", "w");
	if (!out) return -1;
	fprintf(out, "{\"state\":\"%s\",\"reason\":\"%s\",\"time\":%lld,"
		"\"packets\":%llu,\"sampled\":%llu,\"flows\":%llu,\"apps\":[",
		error ? "error" : "running", error ? error : "none",
		(long long)time(NULL), packets, sampled, flow_count);
	for (unsigned int i = 0; i <= MAX_APPS; i++) {
		const struct app *a = &apps[i];
		if (!a->flows) continue;
		fprintf(out, "%s{\"name\":", i ? "," : "");
		quoted(out, i == MAX_APPS ? "Other" : ndpi_get_proto_name(dpi, a->id));
		fputs(",\"category\":", out);
		quoted(out, i == MAX_APPS ? "Other" : ndpi_category_get_name(dpi, a->category));
		fprintf(out, ",\"flows\":%llu,\"bytes\":%llu}", a->flows, a->bytes);
	}
	fputs("]}\n", out);
	int failed = ferror(out);
	if (fclose(out) || failed || stopping) {
		unlink(DIR "worker.tmp");
		return -1;
	}
	return rename(DIR "worker.tmp", DIR "status.json");
}

static const char *window(const char *dev, unsigned long long deadline)
{
	char errbuf[PCAP_ERRBUF_SIZE];
	struct bpf_program bpf;
	const char *err = "capture_unavailable";
	pcap_t *pc = pcap_create(dev, errbuf);
	if (!pc) return err;
	if (pcap_set_snaplen(pc, 1600) || pcap_set_promisc(pc, 0) ||
	    pcap_set_buffer_size(pc, 256 * 1024) || pcap_set_timeout(pc, 50) ||
	    pcap_activate(pc) < 0 || pcap_datalink(pc) != DLT_EN10MB ||
	    pcap_setnonblock(pc, 1, errbuf) ||
	    pcap_compile(pc, &bpf, "not ether multicast and (ip or ip6)", 1, PCAP_NETMASK_UNKNOWN))
		goto done;
	int rc = pcap_setfilter(pc, &bpf);
	pcap_freecode(&bpf);
	if (rc < 0) goto done;
	err = NULL;
	unsigned long long before = packets;
	while (!stopping && now_ms() < deadline && packets-before < MAX_PACKETS) {
		unsigned int left = MAX_PACKETS - (packets - before);
		int count = pcap_dispatch(pc, left < 16 ? (int)left : 16, observe, NULL);
		if (count < 0) { err = "capture_interrupted"; break; }
		if (!count) usleep(25000);
	}
done:
	pcap_close(pc);
	return err;
}

int main(int argc, char **argv)
{
	if (argc != 2) return 2;
	umask(077);
	signal(SIGTERM, finish);
	signal(SIGINT, finish);
	dpi = ndpi_init_detection_module(NULL);
	if (!dpi || ndpi_finalize_initialization(dpi) != 0) {
		publish("engine_unavailable");
		if (dpi) ndpi_exit_detection_module(dpi);
		return 1;
	}
	while (!stopping) {
		unsigned long long start = now_ms();
		const char *error = window(argv[1], start + WINDOW_MS);
		aggregate();
		if (stopping || publish(error) || error) break;
		while (!stopping && now_ms() < start + PERIOD_MS) usleep(250000);
	}
	ndpi_exit_detection_module(dpi);
	return stopping ? 0 : 1;
}
