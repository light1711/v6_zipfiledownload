#include <cstdlib>
#include <cstring>
#include <string>
#include "filament_solver.hpp"

extern "C" {

char* filament_internal_inductance(const char* json, double freq_hz) {
    try {
        si::FilamentModel m = si::fromJson(std::string(json));
        std::complex<double> z = si::internalInductance(m, freq_hz);
        char buf[128];
        std::snprintf(buf, sizeof(buf), "{\"L\":%.17g,\"R\":%.17g}", z.real(), z.imag());
        size_t n = std::strlen(buf);
        char* out = (char*)std::malloc(n + 1);
        std::memcpy(out, buf, n + 1);
        return out;
    } catch (...) {
        const char* err = "{\"L\":0,\"R\":0}";
        size_t n = std::strlen(err);
        char* out = (char*)std::malloc(n + 1);
        std::memcpy(out, err, n + 1);
        return out;
    }
}

double filament_dielectric_loss(const char* json, double freq_hz) {
    try {
        si::FilamentModel m = si::fromJson(std::string(json));
        return si::dielectricLossPerMeter(m, freq_hz);
    } catch (...) {
        return 0.0;
    }
}

}  // extern "C"
